package br.com.ornsoft.kymera;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** A sessão da conta e as chaves do Kymera Guard, cifradas com uma chave do Android Keystore. */
final class Cofre {

    private static final String COFRE = "AndroidKeyStore";
    /** A chave do Android que cifra tudo, com o nome de quando só havia a sessão. */
    private static final String CHAVE = "sessao";
    private static final String GUARD = "guard";
    private static final String CIFRA = "AES/GCM/NoPadding";

    private final SharedPreferences preferencias;
    private final String nome;

    /** A sessão. */
    Cofre(Context contexto) {
        this(contexto, CHAVE);
    }

    private Cofre(Context contexto, String nome) {
        preferencias = contexto.getSharedPreferences("conta", Context.MODE_PRIVATE);
        this.nome = nome;
    }

    /** As chaves do Kymera Guard, que continuam no celular depois de a pessoa sair da conta. */
    static Cofre doGuard(Context contexto) {
        return new Cofre(contexto, GUARD);
    }

    boolean vazio() {
        return !preferencias.contains(nome);
    }

    String ler() {
        String guardada = preferencias.getString(nome, null);
        if (guardada == null) return null;
        try {
            return decifrar(guardada);
        } catch (GeneralSecurityException | IllegalArgumentException erro) {
            // A chave some se o aparelho for restaurado. Basta entrar de novo.
            Log.w("Kymera", "Cofre ilegível: " + nome, erro);
            apagar();
            return null;
        } catch (Exception erro) {
            // Falha temporária do cofre em segundo plano não apaga nada.
            Log.w("Kymera", "Cofre indisponível: " + nome, erro);
            return null;
        }
    }

    void gravar(String texto) throws Exception {
        preferencias.edit().putString(nome, cifrar(texto)).commit();
    }

    void apagar() {
        preferencias.edit().remove(nome).apply();
    }

    private static String cifrar(String texto) throws Exception {
        Cipher cifra = Cipher.getInstance(CIFRA);
        cifra.init(Cipher.ENCRYPT_MODE, chave());
        byte[] cifrado = cifra.doFinal(texto.getBytes(StandardCharsets.UTF_8));
        return base64(cifra.getIV()) + "." + base64(cifrado);
    }

    private static String decifrar(String guardada) throws Exception {
        String[] partes = guardada.split("\\.");
        if (partes.length != 2) throw new GeneralSecurityException("Formato inesperado");
        Cipher cifra = Cipher.getInstance(CIFRA);
        cifra.init(Cipher.DECRYPT_MODE, chave(), new GCMParameterSpec(128, Base64.decode(partes[0], Base64.NO_WRAP)));
        return new String(cifra.doFinal(Base64.decode(partes[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
    }

    private static String base64(byte[] dados) {
        return Base64.encodeToString(dados, Base64.NO_WRAP);
    }

    /** Criada na primeira vez. Ela nunca sai do cofre do aparelho. */
    private static SecretKey chave() throws Exception {
        KeyStore cofre = KeyStore.getInstance(COFRE);
        cofre.load(null);
        if (cofre.getKey(CHAVE, null) instanceof SecretKey existente) return existente;
        KeyGenerator gerador = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, COFRE);
        gerador.init(
            new KeyGenParameterSpec.Builder(CHAVE, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build()
        );
        return gerador.generateKey();
    }
}
