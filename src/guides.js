// What the guides say: each area's name, the kind of thing found there, a short description, and a clue for the
// guidebook before it has been found. Fingerposts name where each path goes and what kind of thing lies that way.
export const AREAS = {
  landing: { name: 'The Landing', kind: 'Where every visit starts', blurb: 'Step ashore. Paths, bridges and stepping stones lead everywhere from the Cove ahead.', clue: '', spot: [5, 38, Math.PI] },
  cove: { name: 'The Cove', kind: 'Language and literacy apps', blurb: 'Six apps for academic English: daily writing and speaking practice, feedback on drafts, using sources, and help with reading.', count: 6, clue: 'The great domed pavilion straight ahead of the landing.', spot: [0, 3.5, 0] },
  lighthouse: { name: 'The Lighthouse', kind: 'A view over the whole island', blurb: 'Click the tower to climb to the lantern gallery. From the top the map fills in.', clue: 'The tall tower on the bridges east of the Cove. Climb it to see everything.', spot: [57.6, -22.6, -1.9] },
  causeway: { name: 'The Causeway', kind: 'Apps across the disciplines', blurb: 'Six apps made with subject colleagues: nuclear physics, history, media literacy and the health sciences, set on stone tablets.', count: 6, clue: 'Stepping stones run north from the furthest pavilion towards the rock arch.', spot: [82, -18, 0] },
  falls: { name: 'Where the Water Falls', kind: 'A crossroads', blurb: 'Three ways meet here. One of them goes into the rock beside the waterfall.', clue: 'Follow the stones north from the first small pavilion.', spot: [22, -62, Math.PI * 0.95] },
  grotto: { name: 'The Grotto', kind: 'Browser games', blurb: 'Ten games glowing in the dark: space battles, fleet tactics, fantasy strategy and a multiplayer reading race.', count: 10, clue: 'Something glows in the rock beside the waterfall. Ten games are hidden there.', spot: [44.5, -79.5, Math.PI * 0.82] },
  lagoon: { name: 'The Hidden Lagoon', kind: 'Coaching and tools for staff', blurb: 'Three lanterns float here: a study coach for students, a theory guide for EAP tutors and a builder for 3D galleries.', count: 3, clue: 'Cliffs keep one lagoon secret. There are two ways in: through the arch, or through the stone.', spot: [77.4, -104, 0] },
  tunnel: { name: "The Smugglers' Tunnel", kind: 'A dark passage', blurb: 'Mind your head. The tunnel runs north under the rock and comes out near the waterfall.', clue: 'West of the Cove, stepping stones lead to a dark opening in the cliffs.', spot: [-29.6, -22, Math.PI * 0.95] },
  workshop: { name: 'The Workshop', kind: 'Games still being made', blurb: "Three games that are not finished yet. Have a look at the cabinets, but they won't open.", count: 3, clue: "The smugglers kept their unfinished work somewhere in the dark.", spot: [-28, -53, Math.PI * 0.8] },
};
export const ORDER = ['landing', 'cove', 'lighthouse', 'causeway', 'falls', 'grotto', 'lagoon', 'tunnel', 'workshop'];

// fingerposts: each arm points at a place and says what kind of thing is there (x, z of where it points)
export const POSTS = {
  'post-cove': [
    { to: [0, 30], name: 'The Landing', kind: 'back to the boat' },
    { to: [35, -17], name: 'Bridges to the Lighthouse', kind: 'the view, and the Causeway beyond' },
    { to: [-14, -2], name: 'West, down the steps', kind: 'a dark passage' },
  ],
  'post-p1': [
    { to: [0, 0], name: 'The Cove', kind: 'language and literacy apps' },
    { to: [60, -24], name: 'The Lighthouse', kind: 'climb for the whole map' },
    { to: [29, -32], name: 'Where the Water Falls', kind: 'something glows in the rock' },
  ],
  'post-falls': [
    { to: [38, -70], name: 'The Grotto', kind: 'browser games' },
    { to: [29, -32], name: 'Back to the bridges', kind: 'the Cove and the Lighthouse' },
    { to: [0, -65], name: 'West, along the stones', kind: 'the way to the tunnel' },
  ],
  'post-arch': [
    { to: [76, -96], name: 'Through the arch', kind: 'somewhere hidden' },
    { to: [79, -40], name: 'The Causeway', kind: 'apps across the disciplines' },
  ],
};
