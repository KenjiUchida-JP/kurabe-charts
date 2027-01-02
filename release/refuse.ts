// `npm publish` and `pnpm publish` run this in the folder of a package, before they pack it. Publishing a file does not run it.
console.error('Do not publish from this folder. Publish the approved files, in the order that docs/RELEASE.md describes.');
process.exit(1);
