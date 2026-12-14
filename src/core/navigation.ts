export type NavigationDocument = { status: number; type: string };
export interface NavigationContract {
  version: 1;
  workspace: string;
  entry: string;
  routes: string;
  mount: string;
  index: string;
  pages: { id: string; path: string; link: string; heading: string }[];
  document: NavigationDocument;
  unknown: NavigationDocument & { path: string; heading: string };
  missingAsset: NavigationDocument & { path: string };
  sentinel: string;
  session?: NavigationDocument & { heading: string; user: string; password: string; submit: string };
  build: string;
  host: string;
  target: string;
}
