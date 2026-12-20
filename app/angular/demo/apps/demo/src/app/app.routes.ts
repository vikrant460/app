import { Route } from '@angular/router';

export const appRoutes: Route[] = [
  {
    path: '',
    loadChildren: () => import('@demo/app-ui').then((m) => m.appUiRoutes),
  },
  { path: '**', redirectTo: '' },
];
