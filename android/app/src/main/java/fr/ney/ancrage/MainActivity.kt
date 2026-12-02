package fr.ney.ancrage

import android.Manifest
import android.app.TimePickerDialog
import android.app.UiModeManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.text.format.DateUtils
import android.view.View
import android.widget.Button
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.Switch
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.NoCredentialException
import androidx.lifecycle.lifecycleScope
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.Firebase
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.auth.auth
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

/* The app around the widget: the Google account whose tasks it shows (the same as in Ancrage), the space it shows, its theme, the
   notifications of today's deadlines and their time, adding it to the home screen. Ancrage itself stays the web app. */
class MainActivity : ComponentActivity() {
    private val store by lazy { Store(this) }
    private lateinit var who: TextView
    private lateinit var account: Button
    private lateinit var spaces: RadioGroup
    private lateinit var spacesTitle: TextView
    private lateinit var status: TextView
    private lateinit var notify: Switch
    private lateinit var notifyAt: Button
    // Android 13+: notifications need the user's permission, asked when they are turned on
    private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) setNotify(true)
        else { notify.isChecked = false; status.text = "Notifications refusées : autorisez-les dans les réglages d'Android (Applis → Ancrage Widget)." }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        who = findViewById(R.id.who)
        account = findViewById(R.id.account)
        spaces = findViewById(R.id.spaces)
        spacesTitle = findViewById(R.id.spaces_title)
        status = findViewById(R.id.status)
        notify = findViewById(R.id.notify)
        notifyAt = findViewById(R.id.notify_at)

        account.setOnClickListener { if (Firebase.auth.currentUser == null) signIn() else signOut() }
        findViewById<Button>(R.id.refresh).setOnClickListener { refresh() }
        findViewById<Button>(R.id.open).setOnClickListener { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(Core.SITE))) }
        findViewById<Button>(R.id.pin).setOnClickListener {
            AppWidgetManager.getInstance(this).requestPinAppWidget(ComponentName(this, TasksWidget::class.java), null, null)
        }
        // the theme of the widget and of this screen: the system's, light or dark
        val themes = mapOf(R.id.theme_system to Colors.SYSTEM, R.id.theme_light to Colors.LIGHT, R.id.theme_dark to Colors.DARK)
        val theme = findViewById<RadioGroup>(R.id.theme)
        theme.check(themes.entries.first { it.value == store.theme }.key)
        theme.setOnCheckedChangeListener { _, id ->
            val picked = themes[id] ?: return@setOnCheckedChangeListener
            if (picked == store.theme) return@setOnCheckedChangeListener
            store.theme = picked
            TasksWidget.updateAll(this)
            applyTheme(this, picked) // this screen redrawn in it
        }
        notify.isChecked = store.notify && Notifier.allowed(this)
        notify.setOnCheckedChangeListener { _, on ->
            if (on == (store.notify && Notifier.allowed(this))) return@setOnCheckedChangeListener
            if (on && !Notifier.allowed(this)) permission.launch(Manifest.permission.POST_NOTIFICATIONS) else setNotify(on)
        }
        notifyAt.setOnClickListener {
            TimePickerDialog(this, { _, h, m ->
                store.notifyAt = h * 60 + m
                showNotify(); Work.morning(this); Notifier.update(this)
            }, store.notifyAt / 60, store.notifyAt % 60, true).show()
        }
        spaces.setOnCheckedChangeListener { group, id ->
            val tag = group.findViewById<RadioButton>(id)?.tag as? String ?: return@setOnCheckedChangeListener
            if (tag != store.space) { store.space = tag; TasksWidget.updateAll(this) }
        }
    }

    override fun onResume() {
        super.onResume()
        show()
        if (Firebase.auth.currentUser != null) refresh()
    }

    private fun setNotify(on: Boolean) {
        store.notify = on
        if (on) Work.schedule(this)
        else if (AppWidgetManager.getInstance(this).getAppWidgetIds(ComponentName(this, TasksWidget::class.java)).isEmpty()) Work.cancel(this)
        else Work.morning(this) // off: its alarm goes, the widget's refreshes stay
        Notifier.update(this)
        showNotify()
    }

    private fun showNotify() {
        notify.isChecked = store.notify && Notifier.allowed(this) // the permission may have been withdrawn meanwhile
        notifyAt.text = "Chaque jour à %d:%02d".format(store.notifyAt / 60, store.notifyAt % 60)
        notifyAt.isEnabled = notify.isChecked
    }

    private fun show() {
        val user = Firebase.auth.currentUser
        who.text = user?.let { "Connecté : ${it.email ?: it.displayName ?: "compte Google"}" } ?: "Non connecté"
        account.text = if (user == null) "Se connecter avec Google" else "Se déconnecter"

        val list = store.view?.optJSONArray("spaces")
        val shown = store.shown()?.optString("id")
        spaces.removeAllViews()
        if (list != null) for (i in 0 until list.length()) {
            val sp = list.getJSONObject(i)
            spaces.addView(RadioButton(this).apply {
                id = View.generateViewId(); tag = sp.optString("id"); text = sp.optString("name")
                isChecked = tag == shown
            })
        }
        val several = (list?.length() ?: 0) > 1
        spaces.visibility = if (several) View.VISIBLE else View.GONE
        spacesTitle.visibility = spaces.visibility

        status.text = store.problem ?: if (store.at > 0)
            "Widget à jour " + DateUtils.getRelativeTimeSpanString(store.at, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS) +
                (if (store.engine != null) " (calculé dans une WebView : le moteur JavaScript d'Android ne répondait pas)." else ".")
        else ""
        showNotify()
        findViewById<Button>(R.id.pin).visibility =
            if (AppWidgetManager.getInstance(this).isRequestPinAppWidgetSupported) View.VISIBLE else View.GONE
    }

    companion object {
        /** This app shown in the theme picked (kept by Android across launches), as the widget is. */
        fun applyTheme(context: Context, theme: String) = context.getSystemService(UiModeManager::class.java).setApplicationNightMode(when (theme) {
            Colors.LIGHT -> UiModeManager.MODE_NIGHT_NO
            Colors.DARK -> UiModeManager.MODE_NIGHT_YES
            else -> UiModeManager.MODE_NIGHT_AUTO
        })
    }

    private fun refresh() = lifecycleScope.launch {
        status.text = "Actualisation…"
        Sync(this@MainActivity).refresh()
        Work.schedule(this@MainActivity)
        show()
    }

    // Google account through Credential Manager, then Firebase Authentication: the same account (uid) as Ancrage on the web
    private fun signIn() = lifecycleScope.launch {
        try {
            val option = GetSignInWithGoogleOption.Builder(getString(R.string.default_web_client_id)).build()
            val res = CredentialManager.create(this@MainActivity)
                .getCredential(this@MainActivity, GetCredentialRequest.Builder().addCredentialOption(option).build())
            val cred = res.credential
            if (cred !is CustomCredential || cred.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) error("réponse inattendue")
            val token = GoogleIdTokenCredential.createFrom(cred.data).idToken
            Firebase.auth.signInWithCredential(GoogleAuthProvider.getCredential(token, null)).await()
            store.problem = null
            show(); refresh()
        } catch (_: GetCredentialCancellationException) {
        } catch (_: NoCredentialException) {
            status.text = "Aucun compte Google sur ce téléphone : ajoutez-en un dans les réglages d'Android."
        } catch (e: Exception) {
            status.text = "Connexion impossible : ${e.message}"
        }
    }

    private fun signOut() = lifecycleScope.launch {
        Firebase.auth.signOut()
        runCatching { CredentialManager.create(this@MainActivity).clearCredentialState(ClearCredentialStateRequest()) }
        store.clear(); store.space = null
        store.problem = "Connectez-vous dans l'appli Ancrage du téléphone."
        TasksWidget.updateAll(this@MainActivity)
        Notifier.update(this@MainActivity)
        show()
    }
}
