/* Cópia de segurança de todo o banco, para a administração do site guardar fora da Hostinger.
   Vai saindo aos poucos, tabela por tabela. Ficam de fora as senhas, as sessões, os convites e o segredo da verificação em duas etapas.
   As fotos não entram (são arquivos grandes): cada condomínio baixa as suas, e a Hostinger guarda a pasta nas cópias dela. */
import { once } from 'node:events';
import { pool } from './banco.mjs';

const TABELAS = [
  ['empresas', '*'], ['usuarios', 'id,empresa_id,papel,nome,email,criado'], ['pedidos', '*'], ['testes_usados', '*'], ['dados', '*'], ['fotos', '*'],
  ['cortesias', '*'], ['atividade', '*'], ['relatorios', '*'], ['avisos', '*'], ['emails', '*'], ['ajustes', '*']
];
export async function baixarCopia(res) {
  const dia = new Date().toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' });
  res.set({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="copia-raio-x-limpeza-${dia}.json"`, 'Cache-Control': 'no-store' });
  const manda = async t => { if (res.destroyed) throw new Error('download interrompido'); if (!res.write(t)) await Promise.race([once(res, 'drain'), once(res, 'close')]); };
  const c = await pool.getConnection();
  try {
    await manda(`{"sistema":"Raio-X Limpeza","gerada_em":${JSON.stringify(new Date().toISOString())},"tabelas":{`);
    for (const [i, [t, cols]] of TABELAS.entries()) {
      await manda(`${i ? ',' : ''}${JSON.stringify(t)}:[`); let n = 0;
      const onde = t === 'ajustes' ? " WHERE chave<>'dono_2fa'" : '';
      const s = c.connection.query(`SELECT ${cols} FROM ${t}${onde}`).stream({ highWaterMark: 200 });
      for await (const r of s) await manda((n++ ? ',' : '') + JSON.stringify(r));
      await manda(']');
    }
    res.end('}}');
  } catch (e) { console.error('cópia do banco', e.message); res.destroy(); }
  finally { c.release(); }
}
