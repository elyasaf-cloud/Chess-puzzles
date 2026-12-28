// Entry point of the website. In Step 1 it only proves that the whole chain works:
// browser -> Nginx -> backend -> back to the browser.
import { apiGet } from "./api/client.js";

async function showApiStatus() {
  const element = document.querySelector("#api-status");
  try {
    const { status } = await apiGet("/health");
    // textContent, never innerHTML: server data must not be interpreted as HTML (XSS).
    element.textContent = `API: ${status}`;
    element.dataset.state = "ok";
  } catch (error) {
    console.error("API health check failed:", error);
    element.textContent = "API: unavailable";
    element.dataset.state = "error";
  }
}

showApiStatus();
