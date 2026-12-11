import './landing.css';

const choices = Array.from(document.querySelectorAll('[data-choice]'));
const feedback = document.getElementById('exhibitFeedback');
const answers = {
  a: ['This goes beyond the source.', 'A reports an improvement in writing, but the study asked about confidence and did not measure writing performance. Choosing to join also means we cannot conclude the group caused the change. B keeps the claim within the evidence.'],
  b: ['This is the stronger claim.', 'B keeps the setting, who took part and what they reported. It does not turn confidence into better writing or imply that the group caused the result.'],
};
for (const button of choices) button.addEventListener('click', () => {
  const [lead, detail] = answers[button.dataset.choice];
  for (const other of choices) other.setAttribute('aria-pressed', String(other === button));
  const p = document.createElement('p');
  const strong = document.createElement('strong');
  strong.textContent = lead;
  p.append(strong, ' ' + detail);
  feedback.replaceChildren(p);
});

const explore = document.getElementById('exploreIsland');
const status = document.getElementById('islandLoad');
const message = document.getElementById('ldMsg');
let started = false, timer;
function showFailure() {
  clearTimeout(timer);
  explore.textContent = '3D island unavailable';
  explore.setAttribute('aria-disabled', 'true');
  status.querySelector('.bar').hidden = true;
  message.textContent = 'The 3D island could not start in this browser. You can still try the exhibit here or browse the teaching apps.';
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
    message.textContent = 'The island is taking longer than usual. The first exhibit and teaching-app list are ready now.';
  }, 14000);
  import('./main.js').catch(showFailure);
}
explore.addEventListener('click', startIsland);
if (new URLSearchParams(location.search).has('skip')) startIsland();
