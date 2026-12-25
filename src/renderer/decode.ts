/** The bytes of a file that's kept inside the app as text. */
export const decode = (address: string) =>
  Uint8Array.from(atob(address.slice(address.indexOf(',') + 1)), (character) => character.charCodeAt(0));
