// QA entry only. Expo continues to register App.tsx through its own entry.
import { AppRegistry } from "react-native-web";
import App from "../../App";
import { bookingData, checkout, roomService } from "../../src/shared/preview";

const search = roomService.search.bind(roomService);
let searches = 0;
let delayNext = false;
let release;
roomService.search = async query => {
  searches++;
  const result = await search(query);
  if (delayNext) {
    delayNext = false;
    await new Promise(resolve => { release = resolve; });
  }
  return result;
};
window.review = {
  get searches() { return searches; },
  delayNextSearch() { delayNext = true; },
  get searchWaiting() { return !!release; },
  releaseSearch() { release(); release = undefined; },
  studentHolds() { return checkout.activeHolds().filter(h => h.owner === "24120001").length; },
  addHistory() {
    // Extend only the owner's past bookings; current availability is unaffected.
    for (let days = 9; days <= 40; days++) {
      const start = Date.parse("2026-12-14T09:00:00+07:00") - days * 86400000;
      bookingData.insertConfirmed({ id: "QA-" + days, room: "101", floor: 1, owner: "24120001",
        start, end: start + 3600000, members: ["24120001", "24120002", "24120003", "24120004"], cancelled: false }, false);
    }
  },
};
AppRegistry.registerComponent("StudySpace", () => App);
AppRegistry.runApplication("StudySpace", {rootTag: document.getElementById("app")});
