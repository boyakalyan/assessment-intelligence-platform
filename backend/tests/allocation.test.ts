import assert from 'node:assert/strict';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createApp } from '../src/app';
import { setDb, SqliteAdapter } from '../src/config/database';

const assessmentId = '60000001-0000-0000-0000-000000000001';
const seededAttemptId = '90000001-0000-0000-0000-000000000004';
const seededQuestionId = '30000001-0000-0000-0000-000000000001';

interface ApiFixture {
  db: SqliteAdapter;
  baseUrl: string;
  candidateToken: string;
  close: () => Promise<void>;
}

interface AttemptPayload {
  attempt: { id: string; status: string };
  questions: Array<{
    attempt_question_id: string;
    stem: string;
    options: Array<Record<string, unknown>>;
    response: {
      selected_option_ids: string[] | null;
      is_flagged: boolean;
    } | null;
  }>;
}

async function createFixture(): Promise<ApiFixture> {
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
    const response = await fetch(`${baseUrl}/auth/candidate/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'rahul.gupta@test.com', password: 'Password1!' }),
    });
    const login = await response.json() as { token?: string };
    assert.equal(response.status, 200, 'seeded candidate login should succeed');
    assert.ok(login.token, 'login should return a candidate token');

    return {
      db,
      baseUrl,
      candidateToken: login.token,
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

async function startAttempt(fixture: ApiFixture, token = fixture.candidateToken): Promise<AttemptPayload> {
  const response = await fetch(`${fixture.baseUrl}/assessments/${assessmentId}/attempts`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
  });
  const body = await response.json() as AttemptPayload;
  assert.equal(response.status, 201, JSON.stringify(body));
  return body;
}

async function getAttempt(fixture: ApiFixture, attemptId: string): Promise<AttemptPayload> {
  const response = await fetch(`${fixture.baseUrl}/attempts/${attemptId}`, {
    headers: { authorization: `Bearer ${fixture.candidateToken}` },
  });
  const body = await response.json() as AttemptPayload;
  assert.equal(response.status, 200, JSON.stringify(body));
  return body;
}

async function getQuestionIds(fixture: ApiFixture, attemptId: string): Promise<string[]> {
  const result = await fixture.db.query<{ question_id: string }>(
    'SELECT question_id FROM attempt_questions WHERE attempt_id = $1 ORDER BY display_order',
    [attemptId]
  );
  return result.rows.map((row) => row.question_id);
}

async function countAttemptQuestions(fixture: ApiFixture, attemptId: string): Promise<number> {
  const result = await fixture.db.queryOne<{ count: number }>(
    'SELECT COUNT(*) AS count FROM attempt_questions WHERE attempt_id = $1',
    [attemptId]
  );
  return Number(result?.count ?? 0);
}

test('completes Rahul seeded partial attempt to all four blueprint questions', async () => {
  const fixture = await createFixture();
  try {
    const payload = await startAttempt(fixture);
    assert.equal(payload.attempt.id, seededAttemptId);
    assert.equal(payload.attempt.status, 'in_progress');
    assert.equal(payload.questions.length, 4);

    const questionIds = await getQuestionIds(fixture, seededAttemptId);
    assert.equal(questionIds.length, 4);
    assert.equal(new Set(questionIds).size, 4);
    assert.ok(questionIds.includes(seededQuestionId), 'the seeded question should remain allocated');
  } finally {
    await fixture.close();
  }
});

test('preserves the allocated question snapshot and saved response while filling a partial attempt', async () => {
  const fixture = await createFixture();
  try {
    const original = await fixture.db.queryOne<{
      id: string;
      question_id: string;
      question_snapshot: string;
      options_snapshot: string;
    }>('SELECT * FROM attempt_questions WHERE attempt_id = $1', [seededAttemptId]);
    assert.ok(original);
    const correctOption = (JSON.parse(original.options_snapshot) as Array<{ id: string; is_correct: boolean }>)
      .find((option) => option.is_correct);
    assert.ok(correctOption);
    await fixture.db.execute(
      `INSERT INTO candidate_responses
       (id, attempt_id, attempt_question_id, selected_option_ids, likert_value, is_flagged, responded_at, updated_at)
       VALUES ($1, $2, $3, $4, NULL, 1, $5, $5)`,
      [
        'd0000001-0000-0000-0000-000000000099',
        seededAttemptId,
        original.id,
        JSON.stringify([correctOption.id]),
        new Date().toISOString(),
      ]
    );

    const payload = await startAttempt(fixture);
    const preservedQuestion = payload.questions.find((question) => question.attempt_question_id === original.id);
    assert.ok(preservedQuestion);
    assert.deepEqual(preservedQuestion.response?.selected_option_ids, [correctOption.id]);
    assert.equal(preservedQuestion.response?.is_flagged, true);

    const after = await fixture.db.queryOne<{ question_snapshot: string; question_id: string }>(
      'SELECT question_snapshot, question_id FROM attempt_questions WHERE id = $1',
      [original.id]
    );
    assert.equal(after?.question_id, original.question_id);
    assert.equal(after?.question_snapshot, original.question_snapshot);
  } finally {
    await fixture.close();
  }
});

test('repeated start and refresh return the same questions without duplicate attempts or allocations', async () => {
  const fixture = await createFixture();
  try {
    const first = await startAttempt(fixture);
    const firstIds = (await getQuestionIds(fixture, seededAttemptId)).sort();
    const refreshed = await getAttempt(fixture, seededAttemptId);
    const second = await startAttempt(fixture);
    const secondIds = (await getQuestionIds(fixture, seededAttemptId)).sort();
    const attemptCount = await fixture.db.queryOne<{ count: number }>(
      'SELECT COUNT(*) AS count FROM assessment_attempts WHERE assessment_id = $1 AND candidate_id = $2',
      [assessmentId, 'c0000000-0000-0000-0000-000000000003']
    );

    assert.equal(second.attempt.id, first.attempt.id);
    assert.deepEqual(refreshed.questions.map((question) => question.attempt_question_id), first.questions.map((question) => question.attempt_question_id));
    assert.deepEqual(second.questions.map((question) => question.attempt_question_id), first.questions.map((question) => question.attempt_question_id));
    assert.deepEqual(secondIds, firstIds);
    assert.equal(await countAttemptQuestions(fixture, seededAttemptId), 4);
    assert.equal(Number(attemptCount?.count), 1);
  } finally {
    await fixture.close();
  }
});

test('insufficient eligible inventory rolls back the start transition and new allocations', async () => {
  const fixture = await createFixture();
  try {
    await fixture.db.execute('UPDATE questions SET is_archived = 1 WHERE id = $1', ['30000001-0000-0000-0000-000000000005']);
    const response = await fetch(`${fixture.baseUrl}/assessments/${assessmentId}/attempts`, {
      method: 'POST',
      headers: { authorization: `Bearer ${fixture.candidateToken}` },
    });
    const body = await response.json() as { error?: { message?: string } };

    assert.equal(response.status, 400);
    assert.match(body.error?.message ?? '', /Insufficient eligible questions/);
    assert.equal(await countAttemptQuestions(fixture, seededAttemptId), 1);
    const attempt = await fixture.db.queryOne<{ status: string }>(
      'SELECT status FROM assessment_attempts WHERE id = $1',
      [seededAttemptId]
    );
    assert.equal(attempt?.status, 'created');
  } finally {
    await fixture.close();
  }
});

test('archiving live questions after start does not alter the candidate snapshot', async () => {
  const fixture = await createFixture();
  try {
    const started = await startAttempt(fixture);
    const before = await getAttempt(fixture, seededAttemptId);
    const questionIds = await getQuestionIds(fixture, seededAttemptId);
    for (const questionId of questionIds) {
      await fixture.db.execute('UPDATE questions SET is_archived = 1 WHERE id = $1', [questionId]);
    }
    const after = await getAttempt(fixture, seededAttemptId);

    assert.deepEqual(after.questions, before.questions);
    assert.deepEqual(after.questions.map((question) => question.attempt_question_id), started.questions.map((question) => question.attempt_question_id));
  } finally {
    await fixture.close();
  }
});

test('different candidates can receive different randomized question sets', async () => {
  const fixture = await createFixture();
  try {
    const extraQuestionId = '30000001-0000-0000-0000-000000000009';
    await fixture.db.execute(
      `INSERT INTO questions
       (id, category_id, stem, question_type, difficulty, default_marks, negative_marks, is_archived, version)
       VALUES ($1, $2, $3, 'mcq_single', 'easy', 1, 0.25, 0, 1)`,
      [extraQuestionId, '10000001-0000-0000-0000-000000000002', 'Extra randomized DSA question']
    );
    await fixture.db.execute(
      `INSERT INTO question_options
       (id, question_id, option_text, display_order, is_correct, likert_value, is_archived)
       VALUES ($1, $3, 'Incorrect', 1, 0, NULL, 0), ($2, $3, 'Correct', 2, 1, NULL, 0)`,
      ['40000001-0000-0000-0000-000000000035', '40000001-0000-0000-0000-000000000036', extraQuestionId]
    );
    const registration = await fetch(`${fixture.baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'allocation-test@example.com',
        name: 'Allocation Test',
        password: 'Candidate123!',
      }),
    });
    const registered = await registration.json() as { token?: string };
    assert.equal(registration.status, 201);
    assert.ok(registered.token);

    const originalRandom = Math.random;
    let seededSet: string[];
    let newCandidateSet: string[];
    try {
      Math.random = () => 0;
      await startAttempt(fixture);
      seededSet = await getQuestionIds(fixture, seededAttemptId);
      const newAttempt = await startAttempt(fixture, registered.token);
      newCandidateSet = await getQuestionIds(fixture, newAttempt.attempt.id);
    } finally {
      Math.random = originalRandom;
    }

    assert.equal(seededSet!.length, 4);
    assert.equal(newCandidateSet!.length, 4);
    assert.equal(new Set(newCandidateSet!).size, 4);
    assert.notDeepEqual([...newCandidateSet!].sort(), [...seededSet!].sort());
    assert.ok(newCandidateSet!.includes(extraQuestionId));
  } finally {
    await fixture.close();
  }
});
