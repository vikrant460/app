describe('demo-e2e', () => {
  beforeEach(() => cy.visit('/'));

  it('should display welcome message', () => {
    cy.get('[data-cy="app-ui"]').should('be.visible');
  });
});
