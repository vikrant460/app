import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AppUi } from './app-ui';

describe('AppUi', () => {
  let component: AppUi;
  let fixture: ComponentFixture<AppUi>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppUi],
    }).compileComponents();

    fixture = TestBed.createComponent(AppUi);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
