import './landing.css';

const explore = document.getElementById('exploreIsland');
const status = document.getElementById('islandLoad');
const message = document.getElementById('ldMsg');
let started = false, timer;
function showFailure() {
  clearTimeout(timer);
  explore.textContent = '3D island unavailable';
  explore.setAttribute('aria-disabled', 'true');
  status.querySelector('.bar').hidden = true;
  message.textContent = 'The 3D island could not start in this browser. You can still browse the teaching apps.';
}
window.addEventListener('hideaway:unavailable', showFailure);
window.addEventListener('hideaway:entered', () => clearTimeout(timer), { once: true });
function startIsland() {
  if (started) return;
  started = true;
  explore.setAttribute('aria-disabled', 'true');
  explore.textContent = 'Opening the island…';
  status.hidden = false;
  timer = setTimeout(() => {
    message.textContent = 'The island is taking longer than usual. You can browse the teaching apps while you wait.';
  }, 14000);
  import('./main.js').catch(showFailure);
}
explore.addEventListener('click', startIsland);
if (new URLSearchParams(location.search).has('skip')) startIsland();
