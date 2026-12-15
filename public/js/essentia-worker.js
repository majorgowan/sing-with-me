// import essentia library
import Essentia from "https://cdn.jsdelivr.net/npm/essentia.js@0.1.1/dist/essentia.js-core.es.js";
// import essentia-wasm-module
import { EssentiaWASM } from "https://cdn.jsdelivr.net/npm/essentia.js@0.1.1/dist/essentia-wasm.es.js";

import { computeAmplitudeEnvelope } from "./utils.js";


const essentia = new Essentia(EssentiaWASM);


self.onmessage = (e) => {

    // get essentia task (type) and payload (channelData) from the event
    const { type, channelData } = e.data;

    try {
        let signal;
        let result;

        // depending on the task
        switch (type) {
            case "rhythm":
                signal = essentia.arrayToVector(channelData);
                result = essentia.RhythmExtractor2013(signal);
                // clean up
                signal.delete();
                break;

            case "key":
                signal = essentia.arrayToVector(channelData);
                result = essentia.KeyExtractor(signal);
                // clean up
                signal.delete();
                break;

            case "melody": {
                signal = essentia.arrayToVector(channelData);
                // note: need { } for scoping variables declared in a case block
                console.log("in worker ... analyzing MELODY");
                self.postMessage({"type": "progress", "value": "I'm doing it you stupid woman!!"});
                self.postMessage({"type": "progress", "value": "Normalizing loudness"});
                const normalized = essentia.EqualLoudness(signal).signal;

                // compute volumen envelope for adding velocity and filtering false positives
                self.postMessage({"type": "progress", "value": "Computing power envelope"});
                const { envelope, frameRate } = computeAmplitudeEnvelope(channelData, 44100, 100, 200);

                self.postMessage({"type": "progress", "value": "Analyzing melodia"});
                // docs: https://mtg.github.io/essentia.js/docs/api/Essentia.html#PredominantPitchMelodia
                //      PredominantPitchMelodia( signal [, binResolution [, filterIterations [, frameSize
                //                                      [, guessUnvoiced [, harmonicWeight [, hopSize
                //                                      [, magnitudeCompression [, magnitudeThreshold
                //                                      [, maxFrequency [, minDuration [, minFrequency
                //                                      [, numberHarmonics [, peakDistributionThreshold
                //                                      [, peakFrameThreshold [, pitchContinuity
                //                                      [, referenceFrequency [, sampleRate [, timeContinuity
                //                                      [, voiceVibrato [, voicingTolerance
                //                                      ] ] ] ] ] ] ] ] ] ] ] ] ] ] ] ] ] ] ] ] )
                // defaults:
                // const melodia = essentia.PredominantPitchMelodia(
                //     normalized, 10, 3, 2048, false, 0.8, 128, 1, 40, 20000, 100,
                //     80, 20, 0.9, 0.9, 27.5625, 55, 44100, 100, false, 0.2
                // );
                const melodia = essentia.PredominantPitchMelodia(
                    normalized, 10, 3, 2048, false, 0.8, 128, 1.0, // defaults
                    10, // magnitudeThreshold (not default)
                    20000, 100, 80, 20, // defaults
                    2.0, // peakDistributionThreshold (not default)
                    0.9, // defaults
                    40,  // pitchContinuity (not default)
                    55, 44100, // defaults
                    250,  // timeContinuity (not default)
                    false, // defaults
                    0.5   // voicingTolerance (not default)
                );
                self.postMessage({"type": "progress", "value": "Analyzing segments"});
                const segments = essentia.PitchContourSegmentation(melodia.pitch, signal);

                self.postMessage({"type": "progress", "value": "Analyzing notes"});
                const notes = essentia.vectorToArray(segments.MIDIpitch);
                self.postMessage({"type": "progress", "value": "Analyzing onsets"});
                const onsets = essentia.vectorToArray(segments.onset);
                self.postMessage({"type": "progress", "value": "Analyzing durations"});
                const durations = essentia.vectorToArray(segments.duration);

                self.postMessage({"type": "progress", "value": "Getting velocities"});
                const volumes = Array.from(onsets).map(t => {
                    const idx = Math.min(Math.floor(t * frameRate), envelope.length - 1);
                    return Math.sqrt(envelope[idx] / Math.max(...envelope));
                });

                const volThresh = 0.1;
                const durThresh = 0.1;

                const cleanNotes = Array.from(notes).map((n, i) => durations[i] > durThresh && volumes[i] > volThresh && n > 0 ? n : null).filter(n => n !== null);
                const cleanOnsets = Array.from(onsets).map((t, i) => durations[i] > durThresh && volumes[i] > volThresh && notes[i] > 0 ? t : null).filter(t => t !== null);
                const cleanDurations = Array.from(durations).map((d, i) => durations[i] > durThresh && volumes[i] > volThresh && notes[i] > 0 ? d : null).filter(d => d !== null);
                const cleanVolumes = volumes.map((v, i) => durations[i] > durThresh && volumes[i] > volThresh && notes[i] > 0 ? v : null).filter(v => v !== null);

                // TODO: implement volumes ("velocities")
                // const volumes = cleanDurations.map(d => 1.0);

                result = {
                    "notes": cleanNotes,
                    "onsets": cleanOnsets,
                    "durations": cleanDurations,
                    "volumes": cleanVolumes,
                };
                // clean up C++ arrays
                signal.delete();
                normalized.delete();
                segments.onset.delete();
                segments.duration.delete();
                segments.MIDIpitch.delete();
                break;

            }
            default:
                throw new Error(`Unknown task ${type}`);

        }

        self.postMessage({
            type,
            result
        });

    } catch (err) {
        console.error(err);
        // console.error(`[${type}] FAILED: ${err}`);
        self.postMessage({
            type,
            "error": err.message
        });
    }

};