const KEY = "hooma.play.games-view";

/** How this device last showed the games. Without storage, Play opens on the list. */
export function keptMapChoice(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "map";
  } catch {
    return false;
  }
}

export function keepMapChoice(showMap: boolean) {
  try {
    window.localStorage.setItem(KEY, showMap ? "map" : "list");
  } catch {
    // Private browsing can refuse storage; the choice then lasts until the page closes.
  }
}
