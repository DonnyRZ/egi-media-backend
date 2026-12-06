# Editorial RBAC

CMS roles are `superadmin` (Super Admin), `editor_in_chief` (Pemimpin Redaksi), and `author` (Penulis). Reader membership is separate and does not grant CMS access. There is no Editor role.

| Capability | Super Admin | Pemimpin Redaksi | Penulis |
| --- | --- | --- | --- |
| Write and edit articles/videos | All content | All content | Own content |
| Submit an article/video for review | Yes | Yes | Own content |
| Approve or request revision | Yes | Yes | No |
| Publish or schedule | Directly | Directly | Own current approved version |
| Manage advertisements | Yes | Yes | No |
| Curate existing page slots | Yes | Yes | Yes |
| Read News Feed and topic statistics | Yes | Yes | Yes |
| Manage video programs/collections and contributor columns | Yes | Yes | No |
| Manage users, roles, media/system configuration and full audit log | Yes | No | No |
| Read subscriber identities | Yes | No | No |

A writer creates a draft, submits for review, receives revision notes if needed, and publishes only after a lead approves the current content version. Saving any content edit increments `editorial_version` and removes approval. Full author PUT requests cannot combine an edit with publishing; approved publication uses the status endpoint. Live user roles are loaded for every authenticated request. Editorial write transactions recheck and lock the live role and exact content version, and include the audit insert atomically.

## Migration order

Apply and **commit** `043_editorial_rbac_types.sql` before applying `044_editorial_approvals.sql`. Existing accounts and content retain their values. Do not seed production accounts or content. A user account can then be assigned `editor_in_chief` through the existing Super Admin user API. Tests create synthetic accounts only in explicitly guarded disposable databases.

Rollback files never silently publish draft videos or coerce staff roles. Resolve approved content before removing approval metadata, and resolve active chief roles before returning to an application that does not support them. PostgreSQL enum labels remain additive. Code rollback must not restore an older database over new editorial work.

## Checks

`tests/editorial-rbac-http.test.cjs` is an opt-in real HTTP test using `RBAC_TEST_CONFIG`, `RBAC_TEST_ACCOUNTS`, and optional `RBAC_TEST_REPORT`. It rejects production databases and origins, tests ownership, forged roles/statuses, live demotion, approval races, audit failure rollback, article/video publication, and chief ad upload/save. It restores its ad slot and removes its owned test content and upload.
