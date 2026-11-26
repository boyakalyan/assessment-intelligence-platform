import assert from 'node:assert/strict';
import { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createApp } from '../src/app';
import { setDb, SqliteAdapter } from '../src/config/database';

const technicalAssessmentId = '60000001-0000-0000-0000-000000000001';
const psychometricAssessmentId = '60000001-0000-0000-0000-000000000002';
const seededAttemptId = '90000001-0000-0000-0000-000000000001';

interface Fixture {
  db: SqliteAdapter;
  baseUrl: string;
  adminToken: string;
  candidateToken: string;
  close: () => Promise<void>;
}

interface SafeQuestion {
  attempt_question_id: string;
  stem: string;
  question_type: 'mcq_single' | 'mcq_multi' | 'likert' | 'sjt';
  allocated_marks: number;
  options: Array<{ id: string; option_text: string; display_order: number }>;
  response: { selected_option_ids: string[] | null; is_flagged: boolean } | null;
}

interface SafeAttempt {
  attempt: { id: string; status: string };
  questions: SafeQuestion[];
}

async function createFixture(): Promise<Fixture> {
  const db = new SqliteAdapter(':memory:');
  db.initSchemaAndSeed(true);
  setDb(db);
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}/api`;

  try {
    const [adminToken, candidateToken] = await Promise.all([
      login(baseUrl, 'admin@anshumat.org', 'Password1!', 'admin'),
      login(baseUrl, 'rahul.gupta@test.com', 'Password1!', 'candidate'),
    ]);
    return {
      db,
      baseUrl,
      adminToken,
      candidateToken,
      close: async () => {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => error ? reject(error) : resolve());
        });
        await db.close();
      },
    };
  } catch (error) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    throw error;
  }
}

async function login(baseUrl: string, email: string, password: string, role: 'admin' | 'candidate'): Promise<string> {
  const response = await fetch(`${baseUrl}/auth/${role}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await response.json() as { token?: string };
  assert.equal(response.status, 200);
  assert.ok(body.token);
  return body.token;
}

async function registerCandidate(baseUrl: string, email: string): Promise<string> {
  const response = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, name: 'Quality Audit Candidate', password: 'Candidate123!' }),
  });
  const body = await response.json() as { token?: string };
  assert.equal(response.status, 201);
  assert.ok(body.token);
  return body.token;
}

function bearer(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

async function startAttempt(fixture: Fixture, token: string, assessmentId: string): Promise<SafeAttempt> {
  const response = await fetch(`${fixture.baseUrl}/assessments/${assessmentId}/attempts`, {
    method: 'POST',
    headers: bearer(token),
  });
  const body = await response.json() as SafeAttempt;
  assert.equal(response.status, 201, JSON.stringify(body));
  return body;
}

async function saveResponse(
  fixture: Fixture,
  token: string,
  attemptId: string,
  questionId: string,
  selectedOptionIds: string[]
): Promise<Response> {
  return fetch(`${fixture.baseUrl}/attempts/${attemptId}/responses`, {
    method: 'PATCH',
    headers: { ...bearer(token), 'content-type': 'application/json' },
    body: JSON.stringify({ attempt_question_id: questionId, selected_option_ids: selectedOptionIds }),
  });
}

async function submit(fixture: Fixture, token: string, attemptId: string) {
  const response = await fetch(`${fixture.baseUrl}/attempts/${attemptId}/submit`, {
    method: 'POST',
    headers: bearer(token),
  });
  return { response, body: await response.json() as Record<string, unknown> };
}

test('enforces roles, attempt ownership, and candidate-safe question payloads', async () => {
  const fixture = await createFixture();
  try {
    const unauthenticated = await fetch(`${fixture.baseUrl}/admin/questions`);
    assert.equal(unauthenticated.status, 401);

    const candidateAdminRequest = await fetch(`${fixture.baseUrl}/admin/questions`, {
      headers: bearer(fixture.candidateToken),
    });
    assert.equal(candidateAdminRequest.status, 403);

    const started = await startAttempt(fixture, fixture.candidateToken, technicalAssessmentId);
    assert.equal(started.questions.length, 4);
    assert.equal(new Set(started.questions.map((question) => question.attempt_question_id)).size, 4);
    for (const question of started.questions) {
      assert.equal('negative_marks' in question, false);
      assert.equal('question_snapshot' in question, false);
      assert.equal('options_snapshot' in question, false);
      for (const option of question.options) {
        assert.equal('is_correct' in option, false);
        assert.equal('likert_value' in option, false);
        assert.deepEqual(Object.keys(option).sort(), ['display_order', 'id', 'option_text']);
      }
    }

    const crossCandidateAttempt = await fetch(`${fixture.baseUrl}/attempts/${seededAttemptId}`, {
      headers: bearer(fixture.candidateToken),
    });
    assert.equal(crossCandidateAttempt.status, 403);

    const question = started.questions.find((item) => item.options.length >= 2);
    assert.ok(question);
    const foreignOption = started.questions.find((item) => item.attempt_question_id !== question.attempt_question_id)?.options[0];
    assert.ok(foreignOption);
    const invalidOptionResponse = await saveResponse(
      fixture,
      fixture.candidateToken,
      started.attempt.id,
      question.attempt_question_id,
      [foreignOption.id]
    );
    assert.equal(invalidOptionResponse.status, 400);
  } finally {
    await fixture.close();
  }
});

test('applies negative marks to wrong single/multiple-choice answers and submission is idempotent', async () => {
  const fixture = await createFixture();
  try {
    const started = await startAttempt(fixture, fixture.candidateToken, technicalAssessmentId);
    let expectedRaw = 0;
    for (const question of started.questions) {
      const row = await fixture.db.queryOne<{
        question_id: string;
        options_snapshot: string;
        allocated_negative_marks: number;
      }>('SELECT question_id, options_snapshot, allocated_negative_marks FROM attempt_questions WHERE id = $1', [question.attempt_question_id]);
      assert.ok(row);
      const options = JSON.parse(row.options_snapshot) as Array<{ id: string; is_correct: boolean }>;
      const wrongOption = options.find((option) => !option.is_correct);
      assert.ok(wrongOption, `seed question ${row.question_id} must have a wrong option`);
      const saved = await saveResponse(fixture, fixture.candidateToken, started.attempt.id, question.attempt_question_id, [wrongOption.id]);
      assert.equal(saved.status, 200);
      expectedRaw -= Number(row.allocated_negative_marks);
    }

    const first = await submit(fixture, fixture.candidateToken, started.attempt.id);
    assert.equal(first.response.status, 200);
    assert.equal(first.body.total_raw_score, expectedRaw);
    assert.equal(first.body.percentage, 0);
    assert.equal(first.body.grade, 'F');

    const repeated = await submit(fixture, fixture.candidateToken, started.attempt.id);
    assert.equal(repeated.response.status, 200);
    assert.equal(repeated.body.id, first.body.id);
    const results = await fixture.db.queryOne<{ count: number }>(
      'SELECT COUNT(*) AS count FROM assessment_results WHERE attempt_id = $1',
      [started.attempt.id]
    );
    assert.equal(Number(results?.count), 1);
  } finally {
    await fixture.close();
  }
});

test('reverse-scores the complete 1-to-5 Likert scale on the server', async () => {
  const fixture = await createFixture();
  try {
    const token = await registerCandidate(fixture.baseUrl, 'reverse-score-audit@example.com');
    const started = await startAttempt(fixture, token, psychometricAssessmentId);
    const positive = started.questions.find((question) => question.stem.includes('double-check my work'));
    const reversed = started.questions.find((question) => question.stem.includes('focus on a single task'));
    assert.ok(positive);
    assert.ok(reversed);
    assert.equal(positive.options.length, 5);
    assert.equal(reversed.options.length, 5);

    const highValue = positive.options[4].id;
    const lowValue = reversed.options[0].id;
    assert.equal((await saveResponse(fixture, token, started.attempt.id, positive.attempt_question_id, [highValue])).status, 200);
    assert.equal((await saveResponse(fixture, token, started.attempt.id, reversed.attempt_question_id, [lowValue])).status, 200);

    const result = await submit(fixture, token, started.attempt.id);
    assert.equal(result.response.status, 200);
    const dimensions = result.body.dimension_scores as Record<string, { name: string; raw: number; weighted: number; band: string }>;
    const conscientiousness = Object.values(dimensions).find((dimension) => dimension.name === 'Conscientiousness');
    assert.ok(conscientiousness);
    assert.equal(conscientiousness.raw, 10);
    assert.equal(conscientiousness.weighted, 10);
    assert.equal(conscientiousness.band, 'High');
  } finally {
    await fixture.close();
  }
});
