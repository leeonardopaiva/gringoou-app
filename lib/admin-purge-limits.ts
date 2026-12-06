/**
 * Quantos usuários cabem numa exclusão em massa. Medido no banco local com 20 ms de latência por consulta
 * (tests/purge/timing.test.ts): a prévia faz ~27 consultas por usuário (+ ~60 de contagem); 25 usuários
 * levam ~6 s com 4 consultas simultâneas, contra os 30 s que a prévia tem. A execução leva ~110 consultas
 * por usuário, dentro de uma transação de até 40 s cada.
 */
export const BULK_DELETE_MAX_USERS = 25;
