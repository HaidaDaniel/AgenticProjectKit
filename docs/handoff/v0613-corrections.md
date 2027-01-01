# Corrections after v0.6.13

Start from stage at `cf22f085c4ba9cbb02c13a0c14e676afba510087`.
The operator requested tasks, fixes and rechecks for the four observations
in the review of the published tag. Keep the published version and tag intact.

Run 0502, 0503 and 0504 in order. Use a separate local task branch at each
integrated stage tip. At the workspace limit use one serial checkout and
direct claims with branch policy off. Verify the committed candidate, obtain
a separate review, check the gate and commit the completed card separately.
Fast-forward stage and recheck the combined changes. Leave publication,
promotion and workspace retirement for separate decisions.
