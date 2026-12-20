import { Routes } from '@angular/router';

export const appUiRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./app-ui').then((m) => m.AppUi),
  },
];
