// Qualified boot chain from 007A and exact slot A candidate from 008.
// The initial OTA selector remains erased. ESP-IDF initializes it on first boot.
export const size = 0x1000000;
export const end = 0x225000;
export const blank = "d5929b7a5ad99f511fc83d7d0b48b85f";
export const tail = "bec7fdac94bd5b81a24d658cc4b70ed8";
export const complete = "65b52a3d61baa1df1dbc321e8b8119ad";
export const parts = [
  ["application", 0x10000, 2180896, "4e5eaa524a7fd6f8800fa912111a3917f09ffdb6a179dfab93819b90ac8f4dcc"],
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
