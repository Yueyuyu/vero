CREATE TABLE projects (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', notes_path TEXT NOT NULL DEFAULT '',
 demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE project_repos (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects ON DELETE CASCADE, name TEXT NOT NULL,
 role TEXT NOT NULL, local_path TEXT NOT NULL, default_branch TEXT NOT NULL, dev_cmd TEXT NOT NULL DEFAULT '',
 verify_cmd TEXT NOT NULL DEFAULT '', UNIQUE(project_id,local_path)
);
CREATE TABLE project_modules (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects ON DELETE CASCADE, name TEXT NOT NULL, UNIQUE(project_id,name)
);
CREATE TABLE tasks (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects ON DELETE RESTRICT, title TEXT NOT NULL, requirement TEXT NOT NULL,
 type TEXT NOT NULL, scope TEXT NOT NULL, priority TEXT NOT NULL, modules_json TEXT NOT NULL, ticket TEXT NOT NULL, iteration TEXT NOT NULL,
 status TEXT NOT NULL, plan TEXT NOT NULL DEFAULT '', plan_version INTEGER NOT NULL DEFAULT 0, branches_json TEXT NOT NULL,
 tool TEXT NOT NULL, approval_id TEXT, active_run_id TEXT, problem TEXT NOT NULL DEFAULT '', snapshot_version INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, completed_at TEXT
);
CREATE TABLE task_approvals (
 id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks ON DELETE CASCADE, plan_version INTEGER NOT NULL, plan TEXT NOT NULL,
 tool TEXT NOT NULL, branches_json TEXT NOT NULL, allowed_paths_json TEXT NOT NULL, idempotency_key TEXT NOT NULL,
 request_hash TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(task_id,idempotency_key)
);
CREATE TABLE task_workspaces (
 id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks ON DELETE CASCADE, repo_id TEXT NOT NULL REFERENCES project_repos ON DELETE RESTRICT,
 base_branch TEXT NOT NULL, base_commit_sha TEXT NOT NULL, branch_name TEXT NOT NULL, worktree_path TEXT NOT NULL, status TEXT NOT NULL,
 error TEXT NOT NULL DEFAULT '', managed_base_sha TEXT, UNIQUE(task_id,repo_id)
);
CREATE TABLE execution_runs (
 id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks ON DELETE CASCADE, approval_id TEXT REFERENCES task_approvals, stage TEXT NOT NULL,
 tool TEXT NOT NULL, status TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', exit_code INTEGER,
 started_at TEXT NOT NULL, finished_at TEXT
);
CREATE UNIQUE INDEX one_open_run ON execution_runs(task_id) WHERE status IN ('preparing','running','cancelling');
CREATE TABLE run_events (
 run_id TEXT NOT NULL REFERENCES execution_runs ON DELETE CASCADE, seq INTEGER NOT NULL, kind TEXT NOT NULL,
 message TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(run_id,seq)
);
CREATE TABLE change_snapshots (
 id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks ON DELETE CASCADE, repo_id TEXT NOT NULL REFERENCES project_repos ON DELETE RESTRICT,
 run_id TEXT NOT NULL REFERENCES execution_runs ON DELETE CASCADE, version INTEGER NOT NULL, base_commit_sha TEXT NOT NULL,
 fingerprint TEXT NOT NULL, files_json TEXT NOT NULL, diff TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(task_id,repo_id,version)
);
CREATE TABLE review_comments (
 id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks ON DELETE CASCADE, snapshot_id TEXT NOT NULL REFERENCES change_snapshots ON DELETE CASCADE,
 file_path TEXT NOT NULL, side TEXT NOT NULL, line_start INTEGER NOT NULL, line_end INTEGER NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL
);
CREATE TABLE verification_items (
 id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks ON DELETE CASCADE, repo_id TEXT REFERENCES project_repos ON DELETE RESTRICT,
 category TEXT NOT NULL, title TEXT NOT NULL, paths_json TEXT NOT NULL DEFAULT '[]', required INTEGER NOT NULL DEFAULT 1,
 required_source TEXT NOT NULL DEFAULT 'any', status TEXT NOT NULL DEFAULT 'pending', source TEXT NOT NULL DEFAULT 'none',
 evidence TEXT NOT NULL DEFAULT '', snapshot_version INTEGER NOT NULL DEFAULT 0, fingerprint TEXT NOT NULL DEFAULT '', stale INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE screenshot_pairs (
 id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks ON DELETE CASCADE, snapshot_version INTEGER NOT NULL, title TEXT NOT NULL,
 viewport TEXT NOT NULL, design_path TEXT, actual_path TEXT, notes TEXT NOT NULL DEFAULT ''
);
CREATE TABLE tool_settings (tool TEXT PRIMARY KEY, executable TEXT NOT NULL DEFAULT '', proxy TEXT NOT NULL DEFAULT '', no_proxy TEXT NOT NULL DEFAULT '');
CREATE TABLE tool_probes (tool TEXT PRIMARY KEY, level INTEGER NOT NULL, version TEXT NOT NULL, message TEXT NOT NULL, checked_at TEXT NOT NULL);
CREATE INDEX tasks_project_status ON tasks(project_id,status);
CREATE INDEX history_time ON tasks(completed_at);

CREATE TABLE create_requests (
 kind TEXT NOT NULL, request_key TEXT NOT NULL, payload_hash TEXT NOT NULL, record_id TEXT NOT NULL,
 PRIMARY KEY(kind, request_key)
);
