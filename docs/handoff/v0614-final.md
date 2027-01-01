# Local corrections after the 0509 review

Start from stage at `8e7378b5d79e109f19c040c8d6e9e42628b82c4d`.
The operator requested a recheck and fixes before release. Keep the existing
local candidate `da77e8241b02b3c2c36fa5f834421f3bd6f4afcf` and its evidence
available throughout the work. No publication, remote changes or tag.

Use separate serial task branches in the existing stage checkout at capacity
with branch policy off. Complete 0510, 0511 and 0512 in order. Verify each
committed candidate and require independent review and an owner gate. Return
to stage by fast-forward after the separate lifecycle commit. Only advance
the local release ref by fast-forward to the reviewed 0512 candidate.
