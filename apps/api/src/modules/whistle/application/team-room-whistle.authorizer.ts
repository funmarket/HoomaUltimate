/** Narrow port: the Teams domain decides who may read or post in a Team Room Whistle. */
export interface TeamRoomWhistleAuthorizer {
  requireTeamRoomAccess(userId: string, teamId: string): Promise<void>;
}
