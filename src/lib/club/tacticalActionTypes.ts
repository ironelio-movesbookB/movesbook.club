export type TacticalActionFields = {
  coachId: string;
  name: string;
  title: string;
  subtitle: string;
  description: string;
};

export type TacticalActionSummary = Omit<TacticalActionFields, 'description'> & {
  id: string;
  workspaceId: string;
  workspaceKind: string;
  coachName: string;
  createdAt: string;
};

export type TacticalActionDetail = TacticalActionSummary & {
  description: string;
  revision: string;
  videoUrl: string;
  frames: {
    timestampMs: number;
    comment: string;
    imageUrl: string;
    attachment?: { kind: 'link'; url: string } | { kind: 'image'; url: string; name: string };
  }[];
};
