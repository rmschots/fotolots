import { ChangeDetectionStrategy, Component } from '@angular/core';

type NavLink = { path: string, label: string, exact: boolean };

@Component({
  selector: 'app-public',
  templateUrl: './public.component.html',
  styleUrl: './public.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class PublicComponent {
  // shown in the toolbar on wide screens and in the menu on narrow ones; the switch is in the stylesheet
  links: NavLink[] = [
    {path: '/', label: 'Home', exact: true},
    {path: '/portfolio', label: 'Portfolio', exact: false},
    {path: '/diensten', label: 'Diensten', exact: false},
    {path: '/over-mij', label: 'Over mij', exact: false},
    {path: '/contact', label: 'Contact', exact: false}
  ];
}
