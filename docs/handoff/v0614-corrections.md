# Corrections before v0.6.14

Start from stage at `5290e85e6b6a27f171db288d1f40b5f42976b0c2`.
The operator approved two tasks for defects found in a second review of the
local candidate. Both defects also exist in the published v0.6.13.

Run 0506 and then 0507 on separate local task branches from the integrated
stage tip. Use the serial checkout and direct claims with branch policy off.
Verify the committed candidate, obtain a separate review, check the gate and
commit the completed card separately. Fast-forward stage.

The review of 0506 found that a receipt can verify a commit without the
implementation when the review preceded the commit. The operator approved
0508 for that defect and 0509 for a new local freeze.

The branch release/v0.6.14 stays at `3663261e58923a597e4ac91bf3380fd9c741b115`
until 0509 replaces it. Publication and promotion need separate decisions.
