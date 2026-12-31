import {size, end, blank, tail, complete, parts, sha, validate, requireCheck} from "./profile.js";

// Production references are hashes only. See README for Waveshare provenance.
// The ROM-compatible checksum filters candidates. Only a complete SHA-256 match
// over 16 MiB (including the erased tail) can enable factory replacement.
const factoryImages = new Map([
  // Same official 20261030 firmware after first boot initializes four
  // ESP-IDF defaults. This pins every byte, including NVS and storage.
  ["bb173c47860e4a38449b37ae1154369e", {
    version:"20261030", digest:"bbbe890efbb9d2532d2fcfa2e5c5702e5e7728536e6a5fee1813dc7980a51135"
  }],
  ["f543752f1e621d8b504b0e3aefed686b", {
    version:"20260318", digest:"a8193189c40502074d5bc266a83fd78987bb3746b30fc8edcdc8bf8bcc48af5a"
  }],
  ["e15fe765df8df6d107a1064a016d585e", {
    version:"20261030", digest:"9cde9793955cb26dcc1d92c83b3090afc5f15f75ee8dcd077e2d0ecd481cd5ac"
  }]
]);

export const usb = {usbVendorId:0x303a, usbProductId:0x1001};
const occupied = "Existing or unknown data found. Use the appropriate update or recovery procedure.";
const incompatible = "This device does not match the supported Mini hardware profile.";

export async function identify(loader, info) {
  requireCheck(info.usbVendorId === usb.usbVendorId && info.usbProductId === usb.usbProductId, incompatible);
  await loader.detectChip();
  const chip = loader.chip;
  requireCheck(chip.CHIP_NAME === "ESP32-S3" && !loader.secureDownloadMode &&
    !loader.detectedRunningStub(), "Unsupported or busy device. Disconnect and reconnect the USB cable.");
  const security = await loader.getSecurityInfo();
  requireCheck(security.chipId === 9 && security.flashCryptCnt === 0 &&
    security.parsedFlags.SECURE_BOOT_EN === false && security.parsedFlags.SECURE_DOWNLOAD_ENABLE === false,
    "Protected or unrecognized hardware. No installation allowed.");
  requireCheck(await chip.getMajorChipVersion(loader) === 0 && await chip.getMinorChipVersion(loader) === 2 &&
    await chip.getPsramCap(loader) === 1, incompatible);
  await chip.postConnect(loader);
  await loader.runStub();
  requireCheck(loader.IS_STUB && await loader.detectFlashSize() === "16MB", incompatible);
}

async function identity(loader) {
  const mac = (await loader.chip.readMac(loader)).toLowerCase();
  requireCheck(/^([a-f0-9]{2}:){5}[a-f0-9]{2}$/.test(mac) && !/^(00:){5}00$|^(ff:){5}ff$/.test(mac), "Unknown device identity.");
  return sha(new TextEncoder().encode("mini-1501:"+mac));
}

export function installer(loader, files, storage, progress) {
  const key = "magic-home.partial.1501";
  let review, started = false;
  async function inspect() {
    await validate(files);
    const unit = await identity(loader);
    const sum = await loader.flashMd5sum(0,size);
    if (sum === blank) return {unit,sum,retry:false};
    const factory = factoryImages.get(sum);
    if (factory) {
      const image = await readRange(0,size,"Verifying Waveshare factory image");
      try {
        requireCheck(await sha(image) === factory.digest,occupied);
      } finally {
        image.fill(0);
      }
      return {unit,sum,retry:false,factory:factory.version};
    }
    // Only resume a known interrupted install on this port's original unit.
    // Do not retrieve any flash contents from an unrelated device.
    requireCheck(sum !== complete && storage.getItem(key) === unit, occupied);
    requireCheck(await loader.flashMd5sum(end,size-end) === tail, occupied);
    const actual = await readRange(0,end,"Checking interrupted installation");
    // A first attempt can only leave full images followed by a single prefix
    // in write order. Reject sparse matches, data in gaps, or changed bytes.
    let interrupted = false;
    for (const {address,data} of files) {
      for (let i=0; i<data.length && !interrupted; i++) {
        if (actual[address+i] !== data[i]) interrupted = true;
        else actual[address+i] = 255;
      }
    }
    requireCheck(actual.every(b=>b===255),occupied);
    return {unit,sum,retry:true};
  }
  async function readRange(address,length,label) {
    const bytes = new Uint8Array(length);
    for (let at=0; at<length; at+=65536) {
      const count = Math.min(65536,length-at);
      const block = await loader.readFlash(address+at,count);
      requireCheck(block.length === count,"Incomplete verification read.");
      bytes.set(block,at);
      progress(label,(at+count)/length);
    }
    return bytes;
  }
  return {
    async review() {
      requireCheck(!review && !started,"Reconnect to start again.");
      review = await inspect();
      return review.retry;
    },
    get factoryVersion() { return review?.factory ?? null; },
    async write(confirmed, eraseConsent) {
      requireCheck(confirmed === true && review && !started,"Confirm the board and package first.");
      requireCheck(!review.factory || eraseConsent === "ERASE","Explicit factory erase confirmation required.");
      started = true;
      progress("Rechecking device and flash",null);
      requireCheck(await identity(loader) === review.unit && await loader.flashMd5sum(0,size) === review.sum,
        "The device or flash changed. Start again.");
      await validate(files);
      storage.setItem(key,review.unit);
      requireCheck(storage.getItem(key) === review.unit,"Enable browser storage for interruption recovery.");
      if (review.factory) {
        progress("Erasing Waveshare factory firmware",null);
        await loader.eraseFlash();
        progress("Checking erased flash",null);
        requireCheck(await identity(loader) === review.unit && await loader.flashMd5sum(0,size) === blank,
          "Erasure could not be verified. No firmware written.");
      }
      // Bootloader last. The write itself never requests a whole-chip erase.
      await loader.writeFlash({
        fileArray:files,flashSize:"keep",flashMode:"keep",flashFreq:"keep",compress:true,eraseAll:false,
        reportProgress(i,done,total) {progress("Writing "+parts[i][0],total ? done/total : null);}
      });
      for (const [name,address,length,hash] of parts) {
        const bytes = await readRange(address,length,"Verifying "+name);
        requireCheck(await sha(bytes) === hash,"Readback failed. Keep the board for recovery.");
      }
      requireCheck(await loader.flashMd5sum(0,size) === complete,"Unexpected flash contents after writing.");
      storage.removeItem(key);
    }
  };
}
