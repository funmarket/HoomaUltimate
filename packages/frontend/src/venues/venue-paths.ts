export const venuesPath = "/athletes/venues";
export const venueNewPath = `${venuesPath}/new`;
export const venueOwnerPath = `${venuesPath}/mine`;
export const venueDetailPath = (id: string) => `${venuesPath}/${encodeURIComponent(id)}`;
export const venueBookingPath = (id: string) => `${venueDetailPath(id)}/book`;
export const venueEditPath = (id: string) => `${venuesPath}/manage/${encodeURIComponent(id)}/edit`;

export const venuePlaceNewPath = `${venuesPath}/places/new`;
