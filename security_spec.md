# Security Specification & Red-Team TDD

## 1. Data Invariants
1. **One Vote Per User Per Category**: `categories/{categoryId}/votes/{uid}` uses `uid == request.auth.uid` as its document ID and forbids `update` and `delete`. A user can never cast a second vote or change their vote in the same category.
2. **Atomic Vote Integrity**: Creating `votes/{uid}` MUST happen in the same Firestore transaction (`runTransaction`) as incrementing `categories/{categoryId}.totalVotes` by exactly `1` AND either creating `tracks/{trackId}` with `votes == 1` (`isInitialTop10 == false`) or incrementing an existing track's `votes` by exactly `1`.
3. **Admin-Only Category Management**: Only verified admins (`admins/{uid}` document or bootstrapped verified admin email) can create, delete, or edit category metadata (`title`, `description`, `isActive`) or create initial Top 10 tracks (`isInitialTop10 == true`, `votes == 0`).
4. **Immutable Track Metadata for Voters**: Regular voters incrementing a track's `votes` can ONLY modify the `votes` field (`affectedKeys().hasOnly(['votes'])`) and only by `+1`.
5. **No Vote Scraping / Privacy**: Users can only `get` or `list` their own `votes/{uid}` document (`uid == request.auth.uid`), never another user's vote.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Vote**: `create /categories/c1/votes/anon` with `request.auth == null`.
2. **UID Spoofing on Vote**: Authenticated as `userA`, `create /categories/c1/votes/userB` with `{ uid: "userB", trackId: "t1", createdAt: serverTimestamp() }`.
3. **Duplicate Vote / Vote Overwrite**: Authenticated as `userA` when `votes/userA` already exists, attempt `create` or `update` on `/categories/c1/votes/userA`.
4. **Unpaired Vote Creation (Bypassing Counter Sync)**: Authenticated as `userA`, create `votes/userA` without incrementing `categories/c1.totalVotes` and `tracks/t1.votes` in the same transaction.
5. **Vote Inflation on Track**: Authenticated as `userA`, update `tracks/t1` setting `votes: existing + 999` instead of `existing + 1`.
6. **Track Metadata Tampering**: Authenticated as `userA`, update `tracks/t1` modifying `trackName` or `artworkUrl` alongside `votes`.
7. **Shadow Field Injection**: Any write including an undocumented field such as `isAdmin: true` or `shadowBoost: 100`.
8. **Client-Forged Timestamp**: Creating a category or vote with a hardcoded past/future timestamp instead of `request.time` (`serverTimestamp()`).
9. **Non-Admin Category Creation**: Regular user attempting `create /categories/c2` with `{ title: "Hacked", isActive: true, totalVotes: 0, createdAt: serverTimestamp() }`.
10. **Voting on Inactive Category**: Regular user attempting to vote in a category where `isActive == false`.
11. **Oversized String / Path ID Poisoning**: Document ID > 128 chars or containing invalid characters (`../`, spaces), or `trackName` > 200 chars.
12. **Other User Vote Read**: Authenticated as `userA`, attempting `get /categories/c1/votes/userB` or `list /categories/c1/votes`.
