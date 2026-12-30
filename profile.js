// Qualified boot chain from 007A and exact slot A candidate from Sprint 010.
// The initial OTA selector remains erased. ESP-IDF initializes it on first boot.
export const size = 0x1000000;
export const end = 0x226000;
export const blank = "d5929b7a5ad99f511fc83d7d0b48b85f";
export const tail = "f76fc6ac705085df15bfd82e15ef2167";
export const complete = "0b50f260c841a5a377ccb7079cdcd23b";
export const parts = [
  ["application", 0x10000, 2184384, "912cf8d63c6e2f1855658ee2566dadb1ee23b611804c7fb73e787f714581255e"],
  ["partitions", 0x8000, 3072, "2c2a8d1ce12cd99a90977b45e8f5a7db8d684a9c4a172bf5327b22b236fd5f1a"],
  ["bootloader", 0, 22096, "d686caad2136760e9ec62345a5f35d4ea3f96192d21f43eaa4e510c8c8b21f44"]
];
export async function sha(data) {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,"0")).join("");
}
export class Stop extends Error {}
export function requireCheck(ok, message) {
  if (!ok) throw new Stop(message);
}
export async function validate(files) {
  requireCheck(files.length === parts.length, "Incomplete package.");
  for (const [i, [name, address, length, hash]] of parts.entries()) {
    const f = files[i];
    requireCheck(f.address === address && f.data instanceof Uint8Array &&
      f.data.length === length && await sha(f.data) === hash, "Invalid " + name + " file. Stop and check the package.");
  }
}
