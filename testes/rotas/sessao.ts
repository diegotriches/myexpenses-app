// Usuário "logado" nos testes de rota: cada arquivo troca pelo usuário que criou.
// Sem importações, para o mock de @/lib/auth poder lê-lo antes de tudo.
export const sessao: { userId: string | null } = { userId: null };
