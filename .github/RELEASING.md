# Publishing SCIM Verify

Configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) once in the settings for the npm package `scimverify`. Choose GitHub Actions, owner `limosa-io`, repository `scimverify`, workflow filename `ci.yml` and leave the environment blank. Only maintainers should be able to push release tags.

1. Update the version with `npm version patch --no-git-tag-version` (or choose minor or major). Merge both package files into main.
2. On the tested main commit, tag the exact stable version with `git tag "v$(node -p "require('./package.json').version")"` and push that tag.
3. Check the CI run. It tests the packed CLI and the Docker image, pushes GHCR tags `X.Y.Z` and `cli-X.Y.Z`, publishes the tested tarball to npm via OIDC and creates the GitHub release. Pushes to main update only the rolling image tags `latest` and `cli` alongside the normal site and service deployment.
4. Verify `npm view scimverify@X.Y.Z version` and run `node scripts/smoke-cli.mjs docker ghcr.io/limosa-io/scimverify:cli-X.Y.Z` on Linux. Replace X.Y.Z with the published version.

If publication stops partway through, rerun failed jobs after fixing the cause. npm versions cannot be overwritten.
