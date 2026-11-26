-- =============================================================================
-- Assessment & Intelligence Platform — SQLite Seed Data
-- Anshumat Foundation — FullStack Internship — Assignment 01
-- Demo Password for all active seed accounts: Password1!
-- =============================================================================

BEGIN;

INSERT INTO users (id, email, name, role, password_hash, is_active)
VALUES
  ('a0000000-0000-0000-0000-000000000001', 'admin@anshumat.org',    'Platform Admin', 'admin',     'scrypt:anshumat2026salt:060b0b9a1c4dc215728a00a7b57734900f70aa84c7d57bddb1ac72c8cd1e488ab7d3177a8db4c724bae163348a5ef5b11bf6409fbdd04945d9f155b4af412558', 1),
  ('a0000000-0000-0000-0000-000000000002', 'review@anshumat.org',   'Priya Reviewer', 'reviewer',  'scrypt:anshumat2026salt:060b0b9a1c4dc215728a00a7b57734900f70aa84c7d57bddb1ac72c8cd1e488ab7d3177a8db4c724bae163348a5ef5b11bf6409fbdd04945d9f155b4af412558', 1),
  ('c0000000-0000-0000-0000-000000000001', 'arjun.sharma@test.com', 'Arjun Sharma',   'candidate', 'scrypt:anshumat2026salt:060b0b9a1c4dc215728a00a7b57734900f70aa84c7d57bddb1ac72c8cd1e488ab7d3177a8db4c724bae163348a5ef5b11bf6409fbdd04945d9f155b4af412558', 1),
  ('c0000000-0000-0000-0000-000000000002', 'meera.iyer@test.com',   'Meera Iyer',     'candidate', 'scrypt:anshumat2026salt:060b0b9a1c4dc215728a00a7b57734900f70aa84c7d57bddb1ac72c8cd1e488ab7d3177a8db4c724bae163348a5ef5b11bf6409fbdd04945d9f155b4af412558', 1),
  ('c0000000-0000-0000-0000-000000000003', 'rahul.gupta@test.com',  'Rahul Gupta',    'candidate', 'scrypt:anshumat2026salt:060b0b9a1c4dc215728a00a7b57734900f70aa84c7d57bddb1ac72c8cd1e488ab7d3177a8db4c724bae163348a5ef5b11bf6409fbdd04945d9f155b4af412558', 1),
  ('c0000000-0000-0000-0000-000000000004', 'sneha.patel@test.com',  'Sneha Patel',    'candidate', 'scrypt:anshumat2026salt:060b0b9a1c4dc215728a00a7b57734900f70aa84c7d57bddb1ac72c8cd1e488ab7d3177a8db4c724bae163348a5ef5b11bf6409fbdd04945d9f155b4af412558', 0)
ON CONFLICT (id) DO NOTHING;

INSERT INTO question_categories (id, parent_id, name, type, description, is_active)
VALUES
  ('10000001-0000-0000-0000-000000000001', NULL, 'Software Engineering', 'domain', 'Core software engineering topics', 1),
  ('10000001-0000-0000-0000-000000000002', '10000001-0000-0000-0000-000000000001', 'Data Structures & Algorithms', 'topic', 'DSA fundamentals and complexity', 1),
  ('10000001-0000-0000-0000-000000000003', '10000001-0000-0000-0000-000000000001', 'Databases', 'topic', 'SQL, relational theory, schema design', 1),
  ('10000001-0000-0000-0000-000000000004', NULL, 'Cognitive & Behavioural', 'domain', 'Psychometric and behavioural assessment', 1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO scoring_dimensions (id, name, description, dimension_type, is_active)
VALUES
  ('20000001-0000-0000-0000-000000000001', 'Logical Reasoning', 'Ability to analyse patterns, reason systematically, and solve logical problems.', 'technical', 1),
  ('20000001-0000-0000-0000-000000000002', 'SQL Proficiency',   'Skill in writing, reading, and reasoning about SQL queries.', 'technical', 1),
  ('20000001-0000-0000-0000-000000000003', 'Conscientiousness', 'Psychometric trait: diligence, care, thoroughness, and responsibility.', 'psychometric', 1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO questions (id, category_id, stem, question_type, difficulty, default_marks, negative_marks, is_archived, version)
VALUES
  ('30000001-0000-0000-0000-000000000001', '10000001-0000-0000-0000-000000000002', 'What is the time complexity of binary search on a sorted array of N elements?', 'mcq_single', 'easy', 1, 0.25, 0, 1),
  ('30000001-0000-0000-0000-000000000002', '10000001-0000-0000-0000-000000000003', 'Which SQL clause is used to filter rows after a GROUP BY operation?', 'mcq_single', 'easy', 1, 0.25, 0, 1),
  ('30000001-0000-0000-0000-000000000003', '10000001-0000-0000-0000-000000000003', 'Which of the following is NOT a valid SQL JOIN type?', 'mcq_single', 'medium', 2, 0.50, 0, 1),
  ('30000001-0000-0000-0000-000000000004', '10000001-0000-0000-0000-000000000002', 'Which of the following data structures support O(1) average-case lookup? (Select all that apply)', 'mcq_multi', 'medium', 2, 0.50, 0, 1),
  ('30000001-0000-0000-0000-000000000005', '10000001-0000-0000-0000-000000000003', 'Which of the following are properties of ACID transactions? (Select all that apply)', 'mcq_multi', 'hard', 3, 0.75, 0, 1),
  ('30000001-0000-0000-0000-000000000006', '10000001-0000-0000-0000-000000000004', 'I always double-check my work before submitting it.', 'likert', 'easy', 1, 0.00, 0, 1),
  ('30000001-0000-0000-0000-000000000007', '10000001-0000-0000-0000-000000000004', 'I find it easy to focus on a single task for extended periods.', 'likert', 'easy', 1, 0.00, 0, 1),
  ('30000001-0000-0000-0000-000000000008', '10000001-0000-0000-0000-000000000004', 'Your team is approaching a critical deadline and a colleague submits code with critical bugs. What do you do?', 'sjt', 'medium', 2, 0.00, 0, 1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO question_options (id, question_id, option_text, display_order, is_correct, likert_value)
VALUES
  ('40000001-0000-0000-0000-000000000001', '30000001-0000-0000-0000-000000000001', 'O(N)',         1, 0, NULL),
  ('40000001-0000-0000-0000-000000000002', '30000001-0000-0000-0000-000000000001', 'O(log N)',     2, 1, NULL),
  ('40000001-0000-0000-0000-000000000003', '30000001-0000-0000-0000-000000000001', 'O(N log N)',   3, 0, NULL),
  ('40000001-0000-0000-0000-000000000004', '30000001-0000-0000-0000-000000000001', 'O(1)',         4, 0, NULL),
  ('40000001-0000-0000-0000-000000000005', '30000001-0000-0000-0000-000000000002', 'WHERE',        1, 0, NULL),
  ('40000001-0000-0000-0000-000000000006', '30000001-0000-0000-0000-000000000002', 'HAVING',       2, 1, NULL),
  ('40000001-0000-0000-0000-000000000007', '30000001-0000-0000-0000-000000000002', 'FILTER',       3, 0, NULL),
  ('40000001-0000-0000-0000-000000000008', '30000001-0000-0000-0000-000000000002', 'QUALIFY',      4, 0, NULL),
  ('40000001-0000-0000-0000-000000000009', '30000001-0000-0000-0000-000000000003', 'INNER JOIN',   1, 0, NULL),
  ('40000001-0000-0000-0000-000000000010', '30000001-0000-0000-0000-000000000003', 'OUTER JOIN',   2, 0, NULL),
  ('40000001-0000-0000-0000-000000000011', '30000001-0000-0000-0000-000000000003', 'DIAGONAL JOIN',3, 1, NULL),
  ('40000001-0000-0000-0000-000000000012', '30000001-0000-0000-0000-000000000003', 'CROSS JOIN',   4, 0, NULL),
  ('40000001-0000-0000-0000-000000000013', '30000001-0000-0000-0000-000000000004', 'Hash Table',   1, 1, NULL),
  ('40000001-0000-0000-0000-000000000014', '30000001-0000-0000-0000-000000000004', 'Sorted Array', 2, 0, NULL),
  ('40000001-0000-0000-0000-000000000015', '30000001-0000-0000-0000-000000000004', 'Hash Set',     3, 1, NULL),
  ('40000001-0000-0000-0000-000000000016', '30000001-0000-0000-0000-000000000004', 'Binary Tree',  4, 0, NULL),
  ('40000001-0000-0000-0000-000000000017', '30000001-0000-0000-0000-000000000005', 'Atomicity',    1, 1, NULL),
  ('40000001-0000-0000-0000-000000000018', '30000001-0000-0000-0000-000000000005', 'Concurrency',  2, 0, NULL),
  ('40000001-0000-0000-0000-000000000019', '30000001-0000-0000-0000-000000000005', 'Isolation',    3, 1, NULL),
  ('40000001-0000-0000-0000-000000000020', '30000001-0000-0000-0000-000000000005', 'Durability',   4, 1, NULL),
  ('40000001-0000-0000-0000-000000000021', '30000001-0000-0000-0000-000000000006', 'Strongly Disagree', 1, 0, 1),
  ('40000001-0000-0000-0000-000000000022', '30000001-0000-0000-0000-000000000006', 'Disagree',          2, 0, 2),
  ('40000001-0000-0000-0000-000000000023', '30000001-0000-0000-0000-000000000006', 'Neutral',           3, 0, 3),
  ('40000001-0000-0000-0000-000000000024', '30000001-0000-0000-0000-000000000006', 'Agree',             4, 0, 4),
  ('40000001-0000-0000-0000-000000000025', '30000001-0000-0000-0000-000000000006', 'Strongly Agree',    5, 0, 5),
  ('40000001-0000-0000-0000-000000000026', '30000001-0000-0000-0000-000000000007', 'Strongly Disagree', 1, 0, 1),
  ('40000001-0000-0000-0000-000000000027', '30000001-0000-0000-0000-000000000007', 'Disagree',          2, 0, 2),
  ('40000001-0000-0000-0000-000000000028', '30000001-0000-0000-0000-000000000007', 'Neutral',           3, 0, 3),
  ('40000001-0000-0000-0000-000000000029', '30000001-0000-0000-0000-000000000007', 'Agree',             4, 0, 4),
  ('40000001-0000-0000-0000-000000000030', '30000001-0000-0000-0000-000000000007', 'Strongly Agree',    5, 0, 5),
  ('40000001-0000-0000-0000-000000000031', '30000001-0000-0000-0000-000000000008', 'Fix the bugs yourself without informing the colleague', 1, 0, NULL),
  ('40000001-0000-0000-0000-000000000032', '30000001-0000-0000-0000-000000000008', 'Raise the issue with the colleague immediately and offer to pair on a fix', 2, 1, NULL),
  ('40000001-0000-0000-0000-000000000033', '30000001-0000-0000-0000-000000000008', 'Escalate directly to the team manager, bypassing the colleague', 3, 0, NULL),
  ('40000001-0000-0000-0000-000000000034', '30000001-0000-0000-0000-000000000008', 'Submit the code as-is and flag for a post-launch review', 4, 0, NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO question_dimension_mappings (id, question_id, dimension_id, weight, reverse_scored)
VALUES
  ('50000001-0000-0000-0000-000000000001', '30000001-0000-0000-0000-000000000001', '20000001-0000-0000-0000-000000000001', 1.00, 0),
  ('50000001-0000-0000-0000-000000000002', '30000001-0000-0000-0000-000000000004', '20000001-0000-0000-0000-000000000001', 1.50, 0),
  ('50000001-0000-0000-0000-000000000003', '30000001-0000-0000-0000-000000000002', '20000001-0000-0000-0000-000000000002', 1.00, 0),
  ('50000001-0000-0000-0000-000000000004', '30000001-0000-0000-0000-000000000005', '20000001-0000-0000-0000-000000000002', 2.00, 0),
  ('50000001-0000-0000-0000-000000000005', '30000001-0000-0000-0000-000000000006', '20000001-0000-0000-0000-000000000003', 1.00, 0),
  ('50000001-0000-0000-0000-000000000006', '30000001-0000-0000-0000-000000000007', '20000001-0000-0000-0000-000000000003', 1.00, 1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO assessments (id, title, description, assessment_type, total_time_minutes, allow_back_navigation, shuffle_questions, is_published, is_archived)
VALUES
  ('60000001-0000-0000-0000-000000000001', 'Technical Screening — Backend 2026', 'Assesses DSA and SQL skills for backend internship candidates. 4 questions allocated per attempt.', 'technical', 60, 1, 1, 1, 0),
  ('60000001-0000-0000-0000-000000000002', 'Psychometric Profile Assessment', 'Measures conscientiousness and behavioural tendencies via Likert and SJT. 3 questions per attempt.', 'psychometric', 30, 0, 0, 1, 0)
ON CONFLICT (id) DO NOTHING;

INSERT INTO assessment_sections (id, assessment_id, title, display_order, time_limit_minutes, marks_per_question, negative_marks, shuffle_questions)
VALUES
  ('70000001-0000-0000-0000-000000000001', '60000001-0000-0000-0000-000000000001', 'Data Structures & Algorithms', 1, 30, NULL, 0.00, 1),
  ('70000001-0000-0000-0000-000000000002', '60000001-0000-0000-0000-000000000001', 'Databases & SQL',              2, 30, NULL, 0.00, 1),
  ('70000001-0000-0000-0000-000000000003', '60000001-0000-0000-0000-000000000002', 'Self-Assessment Statements',   1, 15, NULL, 0.00, 0),
  ('70000001-0000-0000-0000-000000000004', '60000001-0000-0000-0000-000000000002', 'Situational Judgment',         2, 15, NULL, 0.00, 0)
ON CONFLICT (id) DO NOTHING;

INSERT INTO assessment_blueprints (id, assessment_id, section_id, category_id, difficulty, question_count, marks_per_question, negative_marks)
VALUES
  ('80000001-0000-0000-0000-000000000001', '60000001-0000-0000-0000-000000000001', '70000001-0000-0000-0000-000000000001', '10000001-0000-0000-0000-000000000002', 'easy',   1, 1, 0.25),
  ('80000001-0000-0000-0000-000000000002', '60000001-0000-0000-0000-000000000001', '70000001-0000-0000-0000-000000000001', '10000001-0000-0000-0000-000000000002', 'medium', 1, 2, 0.50),
  ('80000001-0000-0000-0000-000000000003', '60000001-0000-0000-0000-000000000001', '70000001-0000-0000-0000-000000000002', '10000001-0000-0000-0000-000000000003', 'easy',   1, 1, 0.25),
  ('80000001-0000-0000-0000-000000000004', '60000001-0000-0000-0000-000000000001', '70000001-0000-0000-0000-000000000002', '10000001-0000-0000-0000-000000000003', 'hard',   1, 3, 0.75),
  ('80000001-0000-0000-0000-000000000005', '60000001-0000-0000-0000-000000000002', '70000001-0000-0000-0000-000000000003', '10000001-0000-0000-0000-000000000004', 'easy',   2, 1, 0.00),
  ('80000001-0000-0000-0000-000000000006', '60000001-0000-0000-0000-000000000002', '70000001-0000-0000-0000-000000000004', '10000001-0000-0000-0000-000000000004', 'medium', 1, 2, 0.00)
ON CONFLICT (id) DO NOTHING;

INSERT INTO assessment_attempts (id, assessment_id, candidate_id, status, started_at, submitted_at, expires_at, meta)
VALUES
  ('90000001-0000-0000-0000-000000000001', '60000001-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'submitted', '2026-11-25T03:30:00.000Z', '2026-11-25T04:17:00.000Z', '2026-11-25T04:30:00.000Z', '{"browser":"Chrome/130","ip_hash":"sha256:abc123"}'),
  ('90000001-0000-0000-0000-000000000002', '60000001-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 'in_progress', '2026-11-26T04:30:00.000Z', NULL, '2026-11-26T05:30:00.000Z', '{"browser":"Firefox/131"}'),
  ('90000001-0000-0000-0000-000000000003', '60000001-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', 'submitted', '2026-11-25T05:00:00.000Z', '2026-11-25T05:22:00.000Z', '2026-11-25T05:30:00.000Z', NULL),
  ('90000001-0000-0000-0000-000000000004', '60000001-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000003', 'created', NULL, NULL, NULL, NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO attempt_questions (id, attempt_id, section_id, question_id, display_order, question_snapshot, options_snapshot, allocated_marks, allocated_negative_marks)
VALUES
  ('b0000001-0000-0000-0000-000000000001', '90000001-0000-0000-0000-000000000001', '70000001-0000-0000-0000-000000000001', '30000001-0000-0000-0000-000000000001', 1,
   '{"id":"30000001-0000-0000-0000-000000000001","stem":"What is the time complexity of binary search on a sorted array of N elements?","question_type":"mcq_single","difficulty":"easy","default_marks":1,"negative_marks":0.25,"category_id":"10000001-0000-0000-0000-000000000002","version":1}',
   '[{"id":"40000001-0000-0000-0000-000000000001","option_text":"O(N)","display_order":1,"is_correct":false,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000002","option_text":"O(log N)","display_order":2,"is_correct":true,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000003","option_text":"O(N log N)","display_order":3,"is_correct":false,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000004","option_text":"O(1)","display_order":4,"is_correct":false,"likert_value":null}]',
   1, 0.25),
  ('b0000001-0000-0000-0000-000000000002', '90000001-0000-0000-0000-000000000001', '70000001-0000-0000-0000-000000000001', '30000001-0000-0000-0000-000000000004', 2,
   '{"id":"30000001-0000-0000-0000-000000000004","stem":"Which of the following data structures support O(1) average-case lookup? (Select all that apply)","question_type":"mcq_multi","difficulty":"medium","default_marks":2,"negative_marks":0.50,"category_id":"10000001-0000-0000-0000-000000000002","version":1}',
   '[{"id":"40000001-0000-0000-0000-000000000013","option_text":"Hash Table","display_order":1,"is_correct":true,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000014","option_text":"Sorted Array","display_order":2,"is_correct":false,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000015","option_text":"Hash Set","display_order":3,"is_correct":true,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000016","option_text":"Binary Tree","display_order":4,"is_correct":false,"likert_value":null}]',
   2, 0.50),
  ('b0000001-0000-0000-0000-000000000003', '90000001-0000-0000-0000-000000000001', '70000001-0000-0000-0000-000000000002', '30000001-0000-0000-0000-000000000002', 1,
   '{"id":"30000001-0000-0000-0000-000000000002","stem":"Which SQL clause is used to filter rows after a GROUP BY operation?","question_type":"mcq_single","difficulty":"easy","default_marks":1,"negative_marks":0.25,"category_id":"10000001-0000-0000-0000-000000000003","version":1}',
   '[{"id":"40000001-0000-0000-0000-000000000005","option_text":"WHERE","display_order":1,"is_correct":false,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000006","option_text":"HAVING","display_order":2,"is_correct":true,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000007","option_text":"FILTER","display_order":3,"is_correct":false,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000008","option_text":"QUALIFY","display_order":4,"is_correct":false,"likert_value":null}]',
   1, 0.25),
  ('b0000001-0000-0000-0000-000000000004', '90000001-0000-0000-0000-000000000001', '70000001-0000-0000-0000-000000000002', '30000001-0000-0000-0000-000000000005', 2,
   '{"id":"30000001-0000-0000-0000-000000000005","stem":"Which of the following are properties of ACID transactions? (Select all that apply)","question_type":"mcq_multi","difficulty":"hard","default_marks":3,"negative_marks":0.75,"category_id":"10000001-0000-0000-0000-000000000003","version":1}',
   '[{"id":"40000001-0000-0000-0000-000000000017","option_text":"Atomicity","display_order":1,"is_correct":true,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000018","option_text":"Concurrency","display_order":2,"is_correct":false,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000019","option_text":"Isolation","display_order":3,"is_correct":true,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000020","option_text":"Durability","display_order":4,"is_correct":true,"likert_value":null}]',
   3, 0.75),
  ('b0000001-0000-0000-0000-000000000005', '90000001-0000-0000-0000-000000000003', '70000001-0000-0000-0000-000000000003', '30000001-0000-0000-0000-000000000006', 1,
   '{"id":"30000001-0000-0000-0000-000000000006","stem":"I always double-check my work before submitting it.","question_type":"likert","difficulty":"easy","default_marks":1,"negative_marks":0.00,"category_id":"10000001-0000-0000-0000-000000000004","version":1}',
   '[{"id":"40000001-0000-0000-0000-000000000021","option_text":"Strongly Disagree","display_order":1,"is_correct":false,"likert_value":1},{"id":"40000001-0000-0000-0000-000000000022","option_text":"Disagree","display_order":2,"is_correct":false,"likert_value":2},{"id":"40000001-0000-0000-0000-000000000023","option_text":"Neutral","display_order":3,"is_correct":false,"likert_value":3},{"id":"40000001-0000-0000-0000-000000000024","option_text":"Agree","display_order":4,"is_correct":false,"likert_value":4},{"id":"40000001-0000-0000-0000-000000000025","option_text":"Strongly Agree","display_order":5,"is_correct":false,"likert_value":5}]',
   1, 0.00),
  ('b0000001-0000-0000-0000-000000000006', '90000001-0000-0000-0000-000000000003', '70000001-0000-0000-0000-000000000003', '30000001-0000-0000-0000-000000000007', 2,
   '{"id":"30000001-0000-0000-0000-000000000007","stem":"I find it easy to focus on a single task for extended periods.","question_type":"likert","difficulty":"easy","default_marks":1,"negative_marks":0.00,"category_id":"10000001-0000-0000-0000-000000000004","version":1}',
   '[{"id":"40000001-0000-0000-0000-000000000026","option_text":"Strongly Disagree","display_order":1,"is_correct":false,"likert_value":1},{"id":"40000001-0000-0000-0000-000000000027","option_text":"Disagree","display_order":2,"is_correct":false,"likert_value":2},{"id":"40000001-0000-0000-0000-000000000028","option_text":"Neutral","display_order":3,"is_correct":false,"likert_value":3},{"id":"40000001-0000-0000-0000-000000000029","option_text":"Agree","display_order":4,"is_correct":false,"likert_value":4},{"id":"40000001-0000-0000-0000-000000000030","option_text":"Strongly Agree","display_order":5,"is_correct":false,"likert_value":5}]',
   1, 0.00),
  ('b0000001-0000-0000-0000-000000000007', '90000001-0000-0000-0000-000000000003', '70000001-0000-0000-0000-000000000004', '30000001-0000-0000-0000-000000000008', 1,
   '{"id":"30000001-0000-0000-0000-000000000008","stem":"Your team is approaching a critical deadline and a colleague submits code with critical bugs. What do you do?","question_type":"sjt","difficulty":"medium","default_marks":2,"negative_marks":0.00,"category_id":"10000001-0000-0000-0000-000000000004","version":1}',
   '[{"id":"40000001-0000-0000-0000-000000000031","option_text":"Fix the bugs yourself without informing the colleague","display_order":1,"is_correct":false,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000032","option_text":"Raise the issue with the colleague immediately and offer to pair on a fix","display_order":2,"is_correct":true,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000033","option_text":"Escalate directly to the team manager, bypassing the colleague","display_order":3,"is_correct":false,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000034","option_text":"Submit the code as-is and flag for a post-launch review","display_order":4,"is_correct":false,"likert_value":null}]',
   2, 0.00),
  ('b0000001-0000-0000-0000-000000000008', '90000001-0000-0000-0000-000000000002', '70000001-0000-0000-0000-000000000001', '30000001-0000-0000-0000-000000000001', 1,
   '{"id":"30000001-0000-0000-0000-000000000001","stem":"What is the time complexity of binary search on a sorted array of N elements?","question_type":"mcq_single","difficulty":"easy","default_marks":1,"negative_marks":0.25,"category_id":"10000001-0000-0000-0000-000000000002","version":1}',
   '[{"id":"40000001-0000-0000-0000-000000000001","option_text":"O(N)","display_order":1,"is_correct":false,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000002","option_text":"O(log N)","display_order":2,"is_correct":true,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000003","option_text":"O(N log N)","display_order":3,"is_correct":false,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000004","option_text":"O(1)","display_order":4,"is_correct":false,"likert_value":null}]',
   1, 0.25),
  ('b0000001-0000-0000-0000-000000000009', '90000001-0000-0000-0000-000000000004', '70000001-0000-0000-0000-000000000001', '30000001-0000-0000-0000-000000000001', 1,
   '{"id":"30000001-0000-0000-0000-000000000001","stem":"What is the time complexity of binary search on a sorted array of N elements?","question_type":"mcq_single","difficulty":"easy","default_marks":1,"negative_marks":0.25,"category_id":"10000001-0000-0000-0000-000000000002","version":1}',
   '[{"id":"40000001-0000-0000-0000-000000000001","option_text":"O(N)","display_order":1,"is_correct":false,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000002","option_text":"O(log N)","display_order":2,"is_correct":true,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000003","option_text":"O(N log N)","display_order":3,"is_correct":false,"likert_value":null},{"id":"40000001-0000-0000-0000-000000000004","option_text":"O(1)","display_order":4,"is_correct":false,"likert_value":null}]',
   1, 0.25)
ON CONFLICT (id) DO NOTHING;

INSERT INTO candidate_responses (id, attempt_id, attempt_question_id, selected_option_ids, likert_value, is_flagged, responded_at, updated_at)
VALUES
  ('d0000001-0000-0000-0000-000000000001', '90000001-0000-0000-0000-000000000001', 'b0000001-0000-0000-0000-000000000001', '["40000001-0000-0000-0000-000000000002"]', NULL, 0, '2026-11-25T03:35:00.000Z', '2026-11-25T03:35:00.000Z'),
  ('d0000001-0000-0000-0000-000000000002', '90000001-0000-0000-0000-000000000001', 'b0000001-0000-0000-0000-000000000002', '["40000001-0000-0000-0000-000000000013","40000001-0000-0000-0000-000000000015"]', NULL, 0, '2026-11-25T03:42:00.000Z', '2026-11-25T03:45:00.000Z'),
  ('d0000001-0000-0000-0000-000000000003', '90000001-0000-0000-0000-000000000001', 'b0000001-0000-0000-0000-000000000003', '["40000001-0000-0000-0000-000000000006"]', NULL, 0, '2026-11-25T04:03:00.000Z', '2026-11-25T04:03:00.000Z'),
  ('d0000001-0000-0000-0000-000000000004', '90000001-0000-0000-0000-000000000001', 'b0000001-0000-0000-0000-000000000004', '["40000001-0000-0000-0000-000000000017","40000001-0000-0000-0000-000000000020"]', NULL, 1, '2026-11-25T04:10:00.000Z', '2026-11-25T04:16:00.000Z'),
  ('d0000001-0000-0000-0000-000000000005', '90000001-0000-0000-0000-000000000003', 'b0000001-0000-0000-0000-000000000005', NULL, 5, 0, '2026-11-25T05:03:00.000Z', '2026-11-25T05:03:00.000Z'),
  ('d0000001-0000-0000-0000-000000000006', '90000001-0000-0000-0000-000000000003', 'b0000001-0000-0000-0000-000000000006', NULL, 4, 0, '2026-11-25T05:06:00.000Z', '2026-11-25T05:06:00.000Z'),
  ('d0000001-0000-0000-0000-000000000007', '90000001-0000-0000-0000-000000000003', 'b0000001-0000-0000-0000-000000000007', '["40000001-0000-0000-0000-000000000032"]', NULL, 0, '2026-11-25T05:18:00.000Z', '2026-11-25T05:18:00.000Z'),
  ('d0000001-0000-0000-0000-000000000008', '90000001-0000-0000-0000-000000000002', 'b0000001-0000-0000-0000-000000000008', '["40000001-0000-0000-0000-000000000001"]', NULL, 0, '2026-11-26T04:38:00.000Z', '2026-11-26T04:38:00.000Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO assessment_results (id, attempt_id, section_scores, dimension_scores, total_raw_score, total_possible_score, percentage, grade, computed_at)
VALUES
  ('e0000001-0000-0000-0000-000000000001', '90000001-0000-0000-0000-000000000001',
   '{"70000001-0000-0000-0000-000000000001":{"raw":3.00,"possible":3,"pct":100.00},"70000001-0000-0000-0000-000000000002":{"raw":0.25,"possible":4,"pct":6.25}}',
   '{"20000001-0000-0000-0000-000000000001":{"raw":3.00,"weighted":4.50,"band":"High"},"20000001-0000-0000-0000-000000000002":{"raw":0.25,"weighted":0.50,"band":"Low"}}',
   3.25, 7, 46.43, 'D', '2026-11-25T04:18:00.000Z'),
  ('e0000001-0000-0000-0000-000000000002', '90000001-0000-0000-0000-000000000003',
   '{"70000001-0000-0000-0000-000000000003":{"raw":2.00,"possible":2,"pct":100.00},"70000001-0000-0000-0000-000000000004":{"raw":2.00,"possible":2,"pct":100.00}}',
   '{"20000001-0000-0000-0000-000000000003":{"raw":6.00,"weighted":6.00,"band":"High"}}',
   4.00, 4, 100.00, 'A', '2026-11-25T05:23:00.000Z')
ON CONFLICT (id) DO NOTHING;

COMMIT;
