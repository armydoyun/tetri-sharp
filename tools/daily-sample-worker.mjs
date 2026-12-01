// tools/daily-sample.mjs의 일꾼: 받은 날짜 묶음을 차례로 만들어 돌려준다(같은 묶음은 앞선 날을 캐시로 다시 쓴다).
import { parentPort } from "node:worker_threads";
import { generateDay } from "../js/modes/daily-puzzle-generation.js";

parentPort?.on("message", keys => parentPort?.postMessage(keys.map(key => generateDay(key))));
