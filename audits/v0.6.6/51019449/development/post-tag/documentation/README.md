# Stable installation guidance · 0389

The operator authorized a separate documentation task after [v0.6.6 tag validation](../README.md). The [post-release record on main](https://github.com/HaidaDaniel/AgenticProjectKit/blob/94756f61ac8f1d4eb6c436d9be9af0a8e9369fde/docs/delivery/workflow-v0.6.6-post-release.md) and the validated release marker now identify v0.6.6. [Commits](commits.txt) preserve 0388 completion, 0389 scope, documentation, amendment and completion as separate steps. The [previous package](https://github.com/HaidaDaniel/AgenticProjectKit/tree/8d7a4df4f4172acaf004f455606148e0b2631c01/audits/v0.6.6/51019449/development) retains the initial post-tag evidence.

The first [verification](verify.log) could not persist a 269-character command under the 240-character evidence limit. The [approved preview](preview.txt) shortened the command to 239 characters and retained both object checks and the same path comparison. The operator explicitly approved digest `f5c13e1b5df3ba7406b2516eb944fc969ca0e99bf0b8c30f0caec44c235dacb4`. The [applied epoch](epoch.log) carried all 12 documentation paths. The [new verification](verify-final.log) settled the initial run as interrupted. All three checks passed on `d9cb45b23ea2f097eb98fccc70181b01f1acf61a`. The [live Gate](gate-final.log) and [Historical Gate](historical.log) passed. The [selected journal fields and original line hashes](bindings.json) show that only the new evidence set was selected. This documentation task required no independent review. The release implementation had its own independent review.

Both [0388](0388-main.log) and [0389](0389-main.log) re-proved on the integrated main checkout. The [GitHub results](main-quality.json) show successful main push checks on [the release merge](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/49339910864) and [the final documentation commit](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/49343414213). The separate [exact release head check](../../hosted-final/github.json) stays bound to `51019449393cf337a1e673926853df79176ae186`.

From a Git checkout with the [published refs](published.txt), verify the annotated tag, unchanged release artifacts and promoted guidance.

```sh
test "$(git rev-parse refs/tags/v0.6.6)" = 36660a86664778b1e54621bb91d0f921e0a475d9
test "$(git rev-parse 'v0.6.6^{}')" = 51019449393cf337a1e673926853df79176ae186
head=94756f61ac8f1d4eb6c436d9be9af0a8e9369fde
git diff --exit-code v0.6.6 "$head" -- docs/releases/v0.6.6.md src dist package.json pnpm-lock.yaml
git show "$head:docs/releases/index.md" | grep -Fx '<!-- APK_VALIDATED_RELEASE: v0.6.6 -->'
```

The Git tag and stable installation guidance are public. A separate GitHub Releases page is outside these validation claims.
