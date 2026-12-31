// Mini 1.0.0. Unchanged build 1501 boot chain.
// The initial OTA selector remains erased. ESP-IDF initializes it on first boot.
export const size = 0x1000000;
export const end = 0x227000;
export const blank = "d5929b7a5ad99f511fc83d7d0b48b85f";
export const tail = "7d564f9ccb00fb8cd5287eb0b804a5ab";
export const complete = "60bc1bd910106cdf494df40d9b69c108";
export const parts = [
  ["application", 0x10000, 2188656, "c17241c46f8b6014cc52f06e5a76b8997ec66f9751e4520f827b1ce4bb17d633"],
  ["partitions", 0x8000, 3072, "2c2a8d1ce12cd99a90977b45e8f5a7db8d684a9c4a172bf5327b22b236fd5f1a"],
  ["bootloader", 0, 22096, "f1373c5fc8d61e16fac24e95e9cddf8b665b556d94ed1d816b2450559934f3f2"]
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
