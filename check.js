import {parts, validate, Stop} from "./profile.js";
import {usb, identify, installer} from "./install.js";

const el = id => document.getElementById(id);
const check = el("match"), connect = el("connect"), install = el("install"), cancel = el("cancel");
const consent = el("consent"), accepted = el("accepted");
function canInstall() {
  return phase === "review" && current && check.checked && accepted.checked &&
    (!current.job.factoryVersion || consent.value === "ERASE");
}
function updateAction() {
  install.disabled = !canInstall();
}
let current, files, driver, phase;
function view(state, title, message) {
  phase = state;
  const journey = el("journey");
  if (journey) journey.hidden = state !== "done";
  el("result").textContent = title;
  el("hint").textContent = message;
  el("progress").hidden = !["checking","writing"].includes(state);
  el("model").hidden = state !== "ready";
  connect.hidden = state !== "ready";
  connect.disabled = !check.checked || state !== "ready";
  install.hidden = cancel.hidden = state !== "review";
  const factory = state === "review" && Boolean(current?.job?.factoryVersion);
  el("factory").hidden = !factory;
  el("version").querySelector("strong").textContent = state === "ready" ? "Current Firmware Version:" : "Target Firmware Version:";
  consent.value = "";
  el("agreement").hidden = state !== "review";
  accepted.checked = false;
  updateAction();
}
function progress(title, value) {
  el("result").textContent = title;
  if (value === null) el("progress").removeAttribute("value");
  else el("progress").value = value;
}
function ready(title="Ready to connect", message="Use a USB data cable. Chrome will ask you to select one serial port.") {
  check.checked = false;
  el("version").hidden = true;
  view("ready",title,message);
}
async function load() {
  if (!window.isSecureContext || !navigator.serial?.requestPort || window.self !== window.top) {
    view("blocked","Web Serial unavailable","Open the installer directly in desktop Chrome over HTTPS or localhost.");
    return;
  }
  try {
    driver = await import("./local/driver.js");
    files = await Promise.all(parts.map(async ([name,address,length]) => {
      const r = await fetch("./local/"+name+".bin",{cache:"no-store",redirect:"error"});
      if (!r.ok) throw new Error();
      const data = new Uint8Array(await r.arrayBuffer());
      if (data.byteLength !== length) throw new Error();
      return {address,data};
    }));
    await validate(files);
    ready();
  } catch {
    view("blocked","Package unavailable","The installer files could not be verified. Installation is disabled.");
  }
}
async function close(session,reset) {
  if (!session || session !== current) return false;
  current = null;
  let ok = true;
  try { if (reset && session.connected) await session.loader.after("hard_reset"); }
  catch { ok = false; }
  try { await session.transport.disconnect(); } catch { ok = false; }
  return ok;
}
consent.oninput = updateAction;
accepted.onchange = updateAction;
check.onchange = () => {el("version").hidden = !check.checked;connect.disabled = phase !== "ready" || !check.checked;};
connect.onclick = async () => {
  if (phase !== "ready" || !check.checked) return;
  view("checking","Checking Mini","Keep USB connected. Checking hardware and all 16 MiB of flash.");
  progress("Select the USB port",null);
  let s;
  try {
    const port = await navigator.serial.requestPort({filters:[usb]});
    const transport = new driver.Transport(port);
    const terminal = {clean(){},write(){},writeLine(){}};
    const loader = new driver.ESPLoader({transport,terminal,baudrate:115200,romBaudrate:115200});
    s = current = {port,loader,transport};
    progress("Checking hardware",null);
    await identify(loader,port.getInfo());
    s.connected = true;
    progress("Checking flash",null);
    s.job = installer(loader,files,localStorage,progress);
    const retry = await s.job.review();
    if (current !== s) return;
    if (s.job.factoryVersion) {
      install.textContent = "Erase and install Mini 1002";
      view("review","Waveshare factory firmware · " + s.job.factoryVersion,
        "Waveshare ESP32-S3-Touch-AMOLED-2.16 · Replace the verified factory image with Magic Box Mini 0.0.6-dev, build 1002.");
      return;
    }
    install.textContent = retry ? "Retry installation" : "Install firmware";
    view("review",retry ? "Interrupted installation found" : "Blank flash confirmed",
      "ESP32-S3 v0.2 · 16 MiB flash · 8 MiB PSRAM. Install Mini 1002 on the board you confirmed? Keep power connected until verification ends.");
  } catch (e) {
    if (s && current !== s) return;
    await close(s,true);
    ready("No firmware written",e instanceof Stop ? e.message : e.name === "NotFoundError" ?
      "Selection canceled. Choose Connect when ready." :
      "Check the cable, close other serial monitors and allow site storage. Reconnect the board before retrying.");
  }
};
cancel.onclick = async () => {
  if (phase !== "review") return;
  view("closing","Disconnecting","No firmware written.");
  const closed = await close(current,true);
  ready("Installation canceled",closed ? "No firmware written." : "Reconnect the USB cable to restart the board.");
};
install.onclick = async () => {
  if (!canInstall()) return;
  const s = current;
  const confirmation = consent.value;
  if (s.job.factoryVersion && confirmation !== "ERASE") return;
  view("writing","Installing Mini 1002","Keep USB connected and this tab open. Each step has its own progress bar.");
  try {
    await s.job.write(true,confirmation);
  } catch (e) {
    await close(s,false);
    ready("Installation stopped", (e instanceof Stop ? e.message+" " : "") +
      "The Mini may be incomplete. Reconnect the same board in this browser and review the checks. If blocked, contact the maintainer.");
    return;
  }
  const rebooted = await close(s,true);
  view("done","Flash verified",(rebooted ? "Restart requested. " : "Reconnect USB to restart. ") +
    "When the welcome screen appears, install Magic Automation Manager (MAM) in Home Assistant. Then connect and adopt your Mini.");
};
navigator.serial?.addEventListener("disconnect",event => {
  if (current?.port === event.target && phase === "review") {
    view("closing","Connection lost","No firmware written.");
    close(current,false).then(()=>ready("Mini disconnected","Reconnect and repeat the checks."));
  }
});
window.addEventListener("beforeunload",e => {
  if (phase === "writing") {e.preventDefault();e.returnValue = true;}
});
load();
