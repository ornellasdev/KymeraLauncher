package br.com.ornsoft.kymera;

import android.app.Activity;
import android.app.Instrumentation;
import android.os.Bundle;
import org.json.JSONArray;
import org.json.JSONObject;

/** Mostra a notificação de uma conversa, de uma menção, de uma ligação, de um pedido de amizade e de um login de mentira, com um projeto do Firebase que não existe. */
public class TesteDeAvisos extends Instrumentation {

    private long id;

    @Override
    public void onCreate(Bundle opcoes) {
        super.onCreate(opcoes);
        id = Long.parseLong(opcoes.getString("id", "1"));
        start();
    }

    @Override
    public void onStart() {
        // Esta linha de execução começa antes do `Kymera.onCreate`, e as duas ligariam o Firebase ao mesmo tempo.
        waitForIdleSync();
        try {
            JSONObject firebase = new JSONObject()
                .put("projeto", "exemplo")
                .put("remetente", "1")
                .put("app", "1:1:android:1")
                .put("chave", "exemplo");
            JSONObject ultima = new JSONObject().put("id", id).put("minha", false).put("texto", "Hoje às 21h?");
            JSONObject conversa = new JSONObject()
                .put("amigo", "bia")
                .put("nome", "Bia")
                .put("novas", 1)
                .put("ultima", ultima);
            Avisos avisos = new Avisos(getTargetContext());
            avisos.ligar("https://exemplo.invalid", firebase);
            avisos.mostrar(new JSONArray().put(conversa));
            JSONObject bia = new JSONObject().put("id", "bia").put("nome", "Bia ligando");
            JSONObject chamada = new JSONObject().put("amigo", "bia").put("pessoas", new JSONArray().put(bia));
            avisos.tocar("ana", new JSONArray().put(chamada));
            avisos.mostrarMencoes(
                new JSONArray().put(
                    new JSONObject()
                        .put("id", id)
                        .put("canal", "7")
                        .put("nomeDoCanal", "geral")
                        .put("servidor", "s1")
                        .put("nomeDoServidor", "Galera")
                        .put("nome", "Caio")
                        .put("texto", "@Ana vem jogar?")
                )
            );
            avisos.mostrarPedidos(new JSONArray().put(new JSONObject().put("id", "eva").put("nome", "Eva")));
            JSONArray chaves = new JSONArray().put(new JSONObject().put("id", "guard-1"));
            if (!Avisos.temChave(chaves, "guard-1") || Avisos.temChave(chaves, "guard-2")) {
                throw new IllegalStateException("Conferência do Guard falhou");
            }
            avisos.mostrarEntradas(new JSONArray().put(new JSONObject().put("de", "computador")));
            // Dá tempo de o Android gravar que esta mensagem já apareceu.
            Thread.sleep(1_000);
            finish(Activity.RESULT_OK, new Bundle());
        } catch (Exception erro) {
            throw new IllegalStateException(erro);
        }
    }
}
