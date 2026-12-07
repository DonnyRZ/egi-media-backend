# Editorial submissions

Super Admin and Pemimpin Redaksi review article, video and curation submissions at
`GET /api/v1/cms/submissions`. Penulis has no access to the queue or its detail and
decision endpoints. Approval alone does not grant a writer publication rights.
Both lead roles can approve and publish through the decision endpoint. Existing
article translation readiness still controls public visibility.

Curation drafts are private to their writer. Submitting records an immutable slot
snapshot, its public revision, media version, and private draft revision. A client
UUID makes retry delivery idempotent. Approval rejects a stale public/media
baseline, concurrent decisions and unavailable content. A newer private draft is
retained when an earlier submission is published.

Notifications to all active lead accounts are committed with submission writes.
Article/video status triggers deliver review and outcome notifications; curation
notifications are part of its publication transaction. Notification action URLs
open the reviewer hub or the writer's content page.

Apply migrations 045 and 046 in order, in a transaction, after a current backup.
045 preserves any existing writer-owned shared curation draft as a private draft.
No production seed is required. Example seed 045 is synthetic and rolls back.
Rollback 046 before 045. The 045 rollback deliberately refuses to erase private
drafts or submission history. Code rollback must never restore an old database
over newer user credentials or editorial work.

Super Admin may update a user's email and set a new password. Email is normalized,
checked for duplicates and encrypted at rest. Only a password hash is stored;
responses and audits exclude passwords/hashes. Omitting password preserves it.
Credential changes require a live Super Admin in the mutation transaction and
retain existing current-account and last-Super-Admin protections.
