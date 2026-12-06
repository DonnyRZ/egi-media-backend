# Active topic assignment

`topics.navigation_active` (migration 036) is the authoritative activation flag. Topic list/detail DTOs include it. The CMS still returns inactive records for administration; content dropdowns filter choices using this flag and the selected category.

`articleTopicGuards` runs within article create/update transactions, before content or relation mutation. It checks ownership by category, takes a shared row lock on the selected topic, and rejects inactive new assignments with a 400 response. A deactivated topic already attached to the same article can be retained, preventing unrelated edits from erasing historical taxonomy. Removing that assignment is allowed; adding it again afterward is rejected while inactive. Creating a new media carousel selection also requires an active topic, considering the activation values submitted by the administrator in the same save.

No new schema or production seed is required. `tests/active-topics-http.test.cjs` is opt-in and guards the dedicated loading QA databases/origins. It verifies metadata, active/cross-media selection, inactive create/update rollback, historical retention/removal, and carousel rejection. Fixtures are removed after testing.
