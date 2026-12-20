# T02 · PA5 · W10 working update

13 December 2026 · Nguyễn Lê Huy · Amber. Week label follows the dated W5 report (8–9 November) plus five weeks. This is a progress snapshot, not minutes of a completed meeting.

| Work | Owner | Target | Evidence and next step |
| --- | --- | --- | --- |
| #8 Health and R201 | Khoa | 11 Dec | [PR #12](https://github.com/khoabautroi/T02_Study_room_booking_system/pull/12) merged on 13 Dec. Automated health checks passed. A device check remains unconfirmed. |
| #8 Holds and confirmation | Khoa | 12–14 Dec | Branch pa5/khoa-bookings-12-13, commit 865c2d8. Sandbox uses test tokens. Integrate the student dependency after review. |
| #9 Authentication | Lê Huy | 12–14 Dec | Branch pa5/le-huy-auth-12-14. Local SMTP and Mongo double, seven API tests passed. Review and live configuration pending. |
| #10 Search | Triết | 11–14 Dec | Four search outcomes not yet evidenced on #10 at this check. Confirm the R201 cases and link the search branch. |
| #11 Admin | Gia Huy | 11–14 Dec | Maintenance cases recorded on #11 and shared on #10. Confirm the deployment and monitoring start time. |

## Risks and next steps

- Khoa and Lê Huy, by 14 Dec: reconcile router registration and dependencies. Keep hold ownership tied to the authenticated MSSV.
- Gia Huy, immediately: check for at least 168 hours of deployment logs before packaging. Record any missing coverage.
- Lê Huy, by 16 Dec: coordinate review, verify real mail and Atlas configuration, configure CI and test permissions.
- Team, 17–22 Dec: integrate, run the PA4 cases, fix defects and prepare the final submission. Internal target 22 Dec, Moodle due 23 Dec at 23:00.

## Meeting and metrics

Proposed Discord check-in 13 Dec, 20:00–20:15 ICT. Attendance, decisions, completion percentages and defect totals await confirmation. One PA5 PR merged at this snapshot (#12, merge ee8465a). No formal GitHub reviews recorded on #12. Track actual commits and reviews through #8–#11. Proposed next check-in 20 Dec at 20:00 ICT.
