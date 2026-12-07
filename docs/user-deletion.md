# Permanent user deletion

The Super Admin delete action removes the user row permanently. The current
account and the last active Super Admin remain protected. Deletion and its audit
are one transaction; an audit failure restores all affected rows and references.

Migration 047 defines an explicit policy for every existing reference to users.
Articles, videos, columns, comments, translation jobs and audit history remain,
with the removed account reference set to null. Account-owned profiles, saved
items, follows, password-reset tokens, notifications and private curation drafts
are removed. Read queries use left joins so content remains visible. Removed
contributors are labelled "Pengguna dihapus" in CMS; the public article byline
retains its existing editorial label.

Creating a user also reclaims a matching legacy soft-deleted email in the same
transaction. A new identity never inherits the old account's contents or rights.
Active duplicate email addresses still fail. Reclaiming is rolled back if creation
or its audit fails.

Apply 047 transactionally with a privileged migration role after a fresh backup.
It changes relationship policies without deleting accounts automatically. The
rollback restores original constraints only when retained nullable references
permit it. A schema/code rollback cannot recreate a permanently deleted account.

Passwords remain one-way bcrypt hashes. Existing passwords cannot be recovered
or returned by any user API. Super Admin can set a replacement; the eye control
reveals only the replacement currently being typed.
