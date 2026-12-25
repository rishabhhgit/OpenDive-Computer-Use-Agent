/** What is signed for the installer of a version, here in the app and in scripts/release.ts. The version is part of it, so an old installer cannot be passed off as a new one. */
export const signed = (version: string, size: number, sha256: string) => Buffer.from(`OpenDive windows ${version} ${size} ${sha256}`)
