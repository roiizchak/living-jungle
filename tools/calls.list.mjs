// Recordings on Wikimedia Commons (titles) and which part of them each of our calls is compared with.
export const REFS = {
  jaguar: ["Jaguar saw.flac"],
  tiger: ["439280 schots angry-tiger.wav"],
  chimp: ["Chimpanzee-Alarm-Call-Production-Meets-Key-Criteria-for-Intentionality-pone.0076674.s004.oga", "Chimpanzee-Alarm-Call-Production-Meets-Key-Criteria-for-Intentionality-pone.0076674.s005.oga", "Chimpanzee-Alarm-Call-Production-Meets-Key-Criteria-for-Intentionality-pone.0076674.s006.oga", "Pant-hoot call made by a male chimpanzee.ogg", "Chimpanzee-drumming-a-spontaneous-performance-with-characteristics-of-human-musical-drumming-srep11320-s2.oga"],
  orang: ["Call-Cultures-in-Orang-Utans?-pone.0036180.s001.ogg", "Call-Cultures-in-Orang-Utans?-pone.0036180.s002.ogg", "Call-Cultures-in-Orang-Utans?-pone.0036180.s003.ogg", "Call-Cultures-in-Orang-Utans?-pone.0036180.s004.ogg", "Speech-Like-Rhythm-in-a-Voiced-and-Voiceless-Orangutan-Call-pone.0116136.s001.oga"],
  macaque: ["Role-of-vocal-tract-characteristics-in-individual-discrimination-by-Japanese-macaques-(Macaca-srep32042-s4.oga", "Role-of-vocal-tract-characteristics-in-individual-discrimination-by-Japanese-macaques-(Macaca-srep32042-s5.oga", "Sound-of-stump-tailed-macaque-(macaca-arctoides).ogg", "Role-of-vocal-tract-characteristics-in-individual-discrimination-by-Japanese-macaques-(Macaca-srep32042-s2.oga"],
  macaw: ["Scarlet macaw 01.wav", "Ara militaris - Military Macaw XC250486.mp3", "Ara severus - Chestnut-fronted Macaw XC519607.mp3"],
  hornbill: ["Great hornbill , Buceros bicornis,call.wav", "Great hornbill , Buceros bicornis,sound.wav", "Great hornbill -Call recording.wav", "Great hornbill song recorded in January 2002 at Castle Rock, Karnataka.wav", "Great hornbill call recording.wav", "Great and Rhino Hornbill.ogg"],
  elephant: ["Elephant voice - trumpeting.ogg", "Bee-Threat-Elicits-Alarm-Call-in-African-Elephants-pone.0010346.s003.ogg", "Bee-Threat-Elicits-Alarm-Call-in-African-Elephants-pone.0010346.s002.ogg", "Bee-Threat-Elicits-Alarm-Call-in-African-Elephants-pone.0010346.s001.ogg", "Elephant sound effect.wav"],
  hog: ["Pig grunt - Erdie.ogg"],
  deer: ["Muntjac HQ 1.ogg", "Barking deer.ogg", "Dongshi Taiwan Muntjac.oga"],
  bear: ["Bear growl.ogg", "Yellowstone sound library - Grizzly Bear vocalizations - 001.mp3", "Yellowstone sound library - Grizzly Bears Roar - 001.mp3", "Grizzly bear sound effect.wav"],
};
/** Allowed difference per measure (see PROGRESS.md; written before tuning). Units: see diff() in calls.measure.mjs. */
export const LIMITS = { length: 0.35, notes: 0.6, note: 0.6, every: 0.35, pitch: 3, range: 5, tone: 0.2, rough: 0.08, spectrum: 6 };
/** Our call (species, kind) against ref = [species, file, from, to]. f0 = where the pitch may be, like = the recording is of a relative or of another situation, part = only an excerpt, so its length and number of notes say nothing, top = highest frequency in the picture. */
export const PAIRS = {
  jaguar0: { id: 'jaguar', k: 0, ref: ['jaguar', 0, 0, 1.39], f0: [30, 400], part: 1, top: 4000 },
  tiger2: { id: 'tiger', k: 2, ref: ['tiger', 0, 10.9, 12.6], f0: [40, 500], like: 'caged tiger, long echo', top: 4000 },
  chimp0: { id: 'chimp', k: 0, ref: ['chimp', 3, 0, 12.5], f0: [150, 2200] },
  chimp1: { id: 'chimp', k: 1, ref: ['chimp', 2, 0.05, 0.75], f0: [150, 1400] },
  chimp2: { id: 'chimp', k: 2, ref: ['chimp', 3, 6.4, 9.2], f0: [400, 2200] },
  chimp4: { id: 'chimp', k: 4, ref: ['chimp', 0, 0.35, 0.63], f0: [200, 900], top: 4000 },
  orang4: { id: 'orang', k: 4, ref: ['orang', 2, 0.38, 0.65], f0: [200, 900], top: 4000 },
  macaque0: { id: 'macaque', k: 0, ref: ['macaque', 0, 0, 0.64], f0: [300, 1500], like: 'Japanese macaque' },
  macaque1: { id: 'macaque', k: 1, ref: ['macaque', 2, 6.2, 7.2], f0: [200, 2500], like: 'stump-tailed macaque' },
  macaw0: { id: 'macaw', k: 0, ref: ['macaw', 0, 3.3, 5], f0: [300, 3000] },
  macaw1: { id: 'macaw', k: 1, ref: ['macaw', 0, 0, 0.8], f0: [200, 1200] },
  hornbill0: { id: 'hornbill', k: 0, ref: ['hornbill', 3, 6.1, 8.3], f0: [60, 1200], part: 1 },
  hornbill4: { id: 'hornbill', k: 4, ref: ['hornbill', 3, 0.5, 1], f0: [150, 900], part: 1 },
  elephant0: { id: 'elephant', k: 0, ref: ['elephant', 1, 1.1, 5.4], f0: [10, 60], top: 1000, like: 'savanna elephant' },
  elephant1: { id: 'elephant', k: 1, ref: ['elephant', 4, 8, 10.6], f0: [200, 900] },
  elephant2: { id: 'elephant', k: 2, ref: ['elephant', 4, 20, 22], f0: [100, 900] },
  hog0: { id: 'hog', k: 0, ref: ['hog', 0, 0, 0.65], f0: [60, 600], like: 'farm pig', part: 1 },
  deer1: { id: 'deer', k: 1, ref: ['deer', 0, 1.5, 2.2], f0: [200, 1500], like: 'muntjac', part: 1 },
  bear1: { id: 'bear', k: 1, ref: ['bear', 0, 1.6, 2.3], f0: [80, 950], like: 'cub, species not named' },
  bear2: { id: 'bear', k: 2, ref: ['bear', 0, 0.1, 1], f0: [80, 950], like: 'cub, species not named' },
};
