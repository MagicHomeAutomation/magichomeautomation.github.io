const result = document.getElementById("result");
const hint = document.getElementById("hint");

if (!window.isSecureContext) {
  result.textContent = "Secure connection required";
  hint.textContent = "Open the installer over HTTPS.";
} else if (typeof navigator.serial?.requestPort !== "function") {
  result.textContent = "Web Serial unavailable";
  hint.textContent = "Open this page in Google Chrome on a computer with Web Serial enabled.";
} else {
  result.textContent = "Web Serial available";
  hint.textContent = "Your browser supports USB serial connections. Device compatibility has not been checked.";
}
