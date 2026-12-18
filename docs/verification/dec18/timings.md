# Browser action timings

All values are milliseconds. Each row compares one observation on 17 December with one on 18 December. Machines were under varying load. No distribution or production speedup can be inferred.

| Action | Earlier UI | Earlier confirmation | Current first DOM frame | Current UI | Current confirmation |
|---|---:|---:|---:|---:|---:|
| Connect | 409 | 550 | 38 | 372 | 464 |
| Accept | 285 | 417 | 88 | 312 | 441 |
| Message | 122 | 123 | 114 | 230 | 232 |
| Send | 220 | 790 | 23 | 326 | 764 |
| Save profile | 633 | 353 | 13 | 796 | 288 |
| Preferences | 149 | 286 | 6 | 248 | 230 |
| Apply | 1079 | 686 | 5 | 1049 | 790 |
| Pause | 662 | 507 | 11 | 762 | 604 |
| Resume | 1190 | 645 | 11 | 1109 | 559 |
| Create listing | — | — | 10 | 249 | 1447 |
| Edit listing | — | — | 7 | 227 | 650 |

The first DOM frame records the first animation frame after a DOM change following the click. It may reflect an unrelated update. UI is the observed button state, text, thread or composer change. Confirmation checks persistence except for Message, which waits for the composer. These timers include Playwright dispatch and polling overhead. UI and confirmation are observed concurrently. Missing observations are marked with a dash.

Create and Edit measure the final submit click through the pending review record, including photo staging for creation. The separate moderator and public visibility steps are covered by the market cycle. Create and Edit had no prior browser baseline. The [earlier recipient delivery test](../recovery.json) observed delivery after 1,065 ms separately from the sender’s local message.
