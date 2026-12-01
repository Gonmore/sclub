export type ReportProvider = {
  module: 'attendance' | 'finance' | 'history';
  tabKey: string;
  label: string;
  permission: string;
  basePath: string;
};

const providers: ReportProvider[] = [];

export function registerReportProvider(p: ReportProvider) {
  providers.push(p);
}

export function listReportProviders() {
  return providers;
}