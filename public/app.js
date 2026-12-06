import { renderTaskGroup } from "./app/tasks/task-group.js";
import { mountCatalogue } from "./app/agriculture/catalogue.js";
import { mountGarden } from "./app/agriculture/garden.js";
import { mountCultivation } from "./app/agriculture/cultivation.js";
import { mountOccupancy, mountOperations } from "./app/agriculture/operations.js";
import { mountSuppliers } from "./app/agriculture/suppliers.js";
import { mountRecipes } from "./app/recipes/mount.js";
import { availableWorkspaces, defaultHashForWorkspace, legacyPageToHash, resolveRoute, workspaceNavItems } from "./app/navigation.js";

const app = document.querySelector("#app");
const modalRoot = document.querySelector("#modal-root");
const toastRoot = document.querySelector("#toast-root");
const loadedFrontendBuild = document.querySelector('meta[name="parcos-build"]')?.getAttribute("content")?.trim() || null;

const state = {
  member: null,
  csrfToken: null,
  setupRequired: false,
  parcName: "ParcOS",
  beds: [],
  areas: [],
  events: [],
  activities: [],
  feed: [],
  feedUnread: 0,
  installPrompt: null,
  installed: window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true,
  notificationPublicKey: "",
  notificationPreferences: {
    configured: false,
    enabled: false,
    frequency: "daily",
    deliveryTime: "18:00",
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Brussels",
    categories: { feedPosts: true, feedReplies: true },
  },
  tasks: [],
  taskPages: { assigned: 0, urgent: 0, available: 0 },
  branding: { login: null, today: null, event: null, public: null },
  publicSite: {
    enabled: false,
    title: "",
    philosophy: "",
    titles: { fr: "", nl: "", en: "" },
    philosophies: { fr: "", nl: "", en: "" },
  },
  members: [],
  systemInfo: { status: "idle", version: null, commit: null, builtAt: null, buildId: null, schemaVersion: null, uptimeSeconds: null, error: "" },
  adminSection: "system",
  mobileMoreOpen: false,
  page: "today",
  filter: "all",
  eventFilter: "all",
  calendarView: "month",
  calendarDate: new Date(),
  search: "",
  selectedAreaId: null,
  selectedBed: null,
  selectedEvent: null,
  publicEvent: null,
  locale: localStorage.getItem("parcos_locale") || "fr",
};

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  state.installPrompt = event;
  if (state.member && state.page === "profile") renderApp();
});

window.addEventListener("appinstalled", () => {
  state.installed = true;
  state.installPrompt = null;
  if (state.member) renderApp();
});

const supportedLocales = ["fr", "nl", "en"];
const localeLabels = { fr: "FR", nl: "NL", en: "EN" };
const localeDateTags = { fr: "fr-BE", nl: "nl-BE", en: "en-GB" };
const genericPeople = {
  fr: { displayName: "Jean Dupont", username: "jean.dupont" },
  nl: { displayName: "Jan Janssen", username: "jan.janssen" },
  en: { displayName: "John Doe", username: "john.doe" },
};

function cameraIcon() {
  return `<svg class="icon camera-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14.5 4.5l1.6 2h2.4a2 2 0 0 1 2 2v8.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V8.5a2 2 0 0 1 2-2h2.4l1.6-2h5z"></path><circle cx="12" cy="13" r="3.5"></circle></svg>`;
}

function editIcon() {
  return `<svg class="icon edit-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"></path></svg>`;
}

const uiTranslations = {
  en: {
    "Aujourd’hui": "Today",
    "Agenda": "Agenda",
    "Potager": "Garden",
    "Profil": "Profile",
    "Se connecter": "Sign in",
    "Nom d’utilisateur": "Username",
    "Mot de passe": "Password",
    "Entrer dans le potager": "Enter the garden",
    "Créer mon profil": "Create my profile",
    "Nouveau mot de passe": "New password",
    "Enregistrer mon profil": "Save my profile",
    "Mes inscriptions": "My registrations",
    "Mon profil": "My profile",
    "Inviter un membre": "Invite a member",
    "Les membres": "Members",
    "Se déconnecter": "Sign out",
    "Tous les événements": "All events",
    "Mes inscriptions": "My registrations",
    "Jour": "Day",
    "Semaine": "Week",
    "Mois": "Month",
    "Créer une invitation": "Create invitation",
    "Je participe": "I will attend",
    "Me désinscrire": "Cancel my registration",
    "Ajouter au calendrier": "Add to calendar",
    "Partager le rendez-vous": "Share event",
    "Modifier l’événement": "Edit event",
    "Qui vient avec vous ?": "Who is coming with you?",
    "Adultes": "Adults",
    "Ados": "Teenagers",
    "Enfants": "Children",
    "Petits": "Little ones",
    "Confirmer": "Confirm",
    "Retour": "Back",
    "Annuler": "Cancel",
    "Publier": "Publish",
    "Enregistrer": "Save",
    "Nouveau rendez-vous": "New event",
    "Modifier l’événement": "Edit event",
    "Titre": "Title",
    "Début": "Start",
    "Fin": "End",
    "Type": "Type",
    "Capacité": "Capacity",
    "Lieu": "Location",
    "Description": "Description",
    "Visibilité": "Visibility",
    "État": "Status",
    "Tous les membres": "All members",
    "Coordinateurs": "Coordinators",
    "Public avec lien": "Public with link",
    "Importer des données": "Import data",
    "Importer le fichier": "Import file",
    "Participants": "Participants",
    "Aucune inscription pour le moment.": "No registrations yet.",
    "Inscrit": "Going",
    "En attente": "Waitlisted",
    "Attente": "Waitlist",
    "Membre": "Member",
    "Coordinateur": "Coordinator",
    "Administrateur": "Administrator",
    "Bonjour": "Hello",
    "Que se passe-t-il au potager ?": "What is happening in the garden?",
    "Le potager aujourd’hui": "The garden today",
    "Voir les planches": "View beds",
    "Prochain rendez-vous": "Next event",
    "À l’agenda": "On the agenda",
    "Tout voir": "View all",
    "Rien de prévu pour le moment": "Nothing planned yet",
    "Les prochains rendez-vous apparaîtront ici.": "Upcoming events will appear here.",
    "En un coup d’œil": "At a glance",
    "État du potager": "Garden status",
    "Disponibles": "Available",
    "Sans photo": "No photo",
    "Récolte ouverte": "Harvest open",
    "Prêt maintenant": "Ready now",
    "Aucun inscrit": "No registrations",
    "Cultiver ensemble": "Growing together",
    "Chantiers, ateliers et moments partagés au potager.": "Workdays, workshops and shared moments in the garden.",
    "Créer un événement": "Create event",
    "Mois précédent": "Previous month",
    "Mois suivant": "Next month",
    "Période affichée": "Displayed period",
    "Événements affichés": "Displayed events",
    "Aucun rendez-vous pour cette période": "No events in this period",
    "Choisissez un autre jour, une autre semaine ou un autre mois.": "Choose another day, week or month.",
    "Se repérer sur place": "Find your way on site",
    "Les potagers": "Gardens",
    "Chaque lieu, ses accès et ses planches.": "Each place, its access and its beds.",
    "Gérer les lieux": "Manage places",
    "Accessible aux membres": "Accessible to members",
    "Accès coordinateurs": "Coordinator access",
    "Lieu du potager partagé.": "Shared garden place.",
    "Ajouter une planche": "Add a bed",
    "Numéro, culture ou emplacement…": "Number, crop or location...",
    "Rechercher une planche": "Search for a bed",
    "Toutes": "All",
    "Aucune planche trouvée": "No beds found",
    "Ajoutez une première planche ou changez de filtre.": "Add a first bed or change the filter.",
    "Essayez un autre filtre ou terme de recherche.": "Try another filter or search term.",
    "Planche disponible": "Available bed",
    "Culture à préciser": "Crop to specify",
    "Mis à jour": "Updated",
    "Photo à ajouter": "Add photo",
    "Nom affiché": "Display name",
    "À propos": "About",
    "Langue": "Language",
    "Mot de passe actuel": "Current password",
    "Nouveau mot de passe": "New password",
    "facultatif": "optional",
    "requis pour le modifier": "required to change it",
  },
};

Object.assign(uiTranslations.en, {
  "Notre potager, ensemble": "Our garden, together",
  "Bienvenue dans votre espace ParcOS.": "Welcome to your ParcOS space.",
  "L’espace privé des membres pour observer, cultiver et partager.": "The private member space to observe, grow and share.",
  "Espace membres": "Member area",
  "Utilisez le nom d’utilisateur reçu lors de votre invitation.": "Use the username from your invitation.",
  "Pas encore de profil ? Un coordinateur peut vous remettre une invitation ParcOS.": "No profile yet? A coordinator can give you a ParcOS invitation.",
  "À venir": "Upcoming",
  "Mon compte": "My account",
  "Vous n’êtes inscrit à aucun événement à venir.": "You are not registered for any upcoming events.",
  "Nouvel accès": "New access",
  "Administration": "Administration",
  "Fichier CSV": "CSV file",
  "Traductions du contenu": "Content translations",
  "Exporter les textes à traduire": "Export text to translate",
  "Réimporter les traductions": "Import translations",
  "Fichier JSON traduit": "Translated JSON file",
  "Télécharger le fichier horodaté": "Download timestamped file",
  "Les traductions ont été importées.": "Translations were imported.",
  "Changer de langue": "Change language",
  "Ouvrir mon profil": "Open my profile",
  "Navigation principale": "Main navigation",
  "Le journal": "The log",
  "Activité récente": "Recent activity",
  "Rien de consigné pour le moment": "Nothing logged yet",
  "Accueil et connexion": "Welcome and sign-in",
  "Page Aujourd’hui": "Today page",
  "Événements": "Events",
  "Identité du jardin": "Garden identity",
  "Images de l’application": "App images",
  "Image neutre": "Neutral image",
  "Remplacer": "Replace",
  "Choisir une photo": "Choose photo",
  "Utiliser l’image neutre": "Use neutral image",
  "Appuyez sur l'appareil photo pour ajouter ou changer votre photo.": "Tap the camera to add or change your photo.",
  "Votre rôle ou ce que vous aimez faire au potager…": "Your role or what you enjoy doing in the garden...",
  "Mot de passe actuel": "Current password",
  "Créer un lien valable 7 jours et partagez-le par votre canal habituel.": "Create a link valid for 7 days and share it through your usual channel.",
  "Profils": "Profiles",
  "Importer le fichier": "Import file",
  "Fichier de traduction JSON": "Translation JSON file",
});

uiTranslations.nl = {
  "Aujourd’hui": "Vandaag",
  "Agenda": "Agenda",
  "Potager": "Moestuin",
  "Profil": "Profiel",
  "Se connecter": "Aanmelden",
  "Nom d’utilisateur": "Gebruikersnaam",
  "Mot de passe": "Wachtwoord",
  "Entrer dans le potager": "Naar de moestuin",
  "Créer mon profil": "Mijn profiel aanmaken",
  "Nouveau mot de passe": "Nieuw wachtwoord",
  "Enregistrer mon profil": "Mijn profiel opslaan",
  "Mes inscriptions": "Mijn inschrijvingen",
  "Mon profil": "Mijn profiel",
  "Inviter un membre": "Een lid uitnodigen",
  "Les membres": "Leden",
  "Se déconnecter": "Afmelden",
  "Tous les événements": "Alle activiteiten",
  "Jour": "Dag",
  "Semaine": "Week",
  "Mois": "Maand",
  "Créer une invitation": "Uitnodiging aanmaken",
  "Je participe": "Ik neem deel",
  "Me désinscrire": "Mijn inschrijving annuleren",
  "Ajouter au calendrier": "Aan agenda toevoegen",
  "Partager le rendez-vous": "Activiteit delen",
  "Modifier l’événement": "Activiteit bewerken",
  "Qui vient avec vous ?": "Wie komt er mee?",
  "Adultes": "Volwassenen",
  "Ados": "Tieners",
  "Enfants": "Kinderen",
  "Petits": "Kleintjes",
  "Confirmer": "Bevestigen",
  "Retour": "Terug",
  "Annuler": "Annuleren",
  "Publier": "Publiceren",
  "Enregistrer": "Opslaan",
  "Nouveau rendez-vous": "Nieuwe activiteit",
  "Titre": "Titel",
  "Début": "Begin",
  "Fin": "Einde",
  "Type": "Type",
  "Capacité": "Capaciteit",
  "Lieu": "Locatie",
  "Description": "Beschrijving",
  "Visibilité": "Zichtbaarheid",
  "État": "Status",
  "Tous les membres": "Alle leden",
  "Coordinateurs": "Coördinatoren",
  "Public avec lien": "Openbaar via link",
  "Importer des données": "Gegevens importeren",
  "Importer le fichier": "Bestand importeren",
  "Participants": "Deelnemers",
  "Aucune inscription pour le moment.": "Nog geen inschrijvingen.",
  "Inscrit": "Ingeschreven",
  "En attente": "Op de wachtlijst",
  "Attente": "Wachtlijst",
  "Membre": "Lid",
  "Coordinateur": "Coördinator",
  "Administrateur": "Beheerder",
  "Bonjour": "Hallo",
  "Que se passe-t-il au potager ?": "Wat gebeurt er in de moestuin?",
  "Le potager aujourd’hui": "De moestuin vandaag",
  "Voir les planches": "Bedden bekijken",
  "Prochain rendez-vous": "Volgende activiteit",
  "À l’agenda": "Op de agenda",
  "Tout voir": "Alles bekijken",
  "Rien de prévu pour le moment": "Momenteel niets gepland",
  "Les prochains rendez-vous apparaîtront ici.": "Komende activiteiten verschijnen hier.",
  "En un coup d’œil": "In één oogopslag",
  "État du potager": "Status van de moestuin",
  "Disponibles": "Beschikbaar",
  "Sans photo": "Zonder foto",
  "Récolte ouverte": "Oogst beschikbaar",
  "Prêt maintenant": "Nu klaar",
  "Aucun inscrit": "Geen inschrijvingen",
  "Cultiver ensemble": "Samen tuinieren",
  "Chantiers, ateliers et moments partagés au potager.": "Werkdagen, workshops en gedeelde momenten in de moestuin.",
  "Créer un événement": "Activiteit aanmaken",
  "Mois précédent": "Vorige maand",
  "Mois suivant": "Volgende maand",
  "Période affichée": "Getoonde periode",
  "Événements affichés": "Getoonde activiteiten",
  "Aucun rendez-vous pour cette période": "Geen activiteiten in deze periode",
  "Choisissez un autre jour, une autre semaine ou un autre mois.": "Kies een andere dag, week of maand.",
  "Se repérer sur place": "De weg vinden",
  "Les potagers": "Moestuinen",
  "Chaque lieu, ses accès et ses planches.": "Elke plek met haar toegang en bedden.",
  "Gérer les lieux": "Locaties beheren",
  "Accessible aux membres": "Toegankelijk voor leden",
  "Accès coordinateurs": "Toegang voor coördinatoren",
  "Lieu du potager partagé.": "Plek in de gedeelde moestuin.",
  "Ajouter une planche": "Bed toevoegen",
  "Numéro, culture ou emplacement…": "Nummer, gewas of locatie...",
  "Rechercher une planche": "Bed zoeken",
  "Toutes": "Alle",
  "Aucune planche trouvée": "Geen bedden gevonden",
  "Ajoutez une première planche ou changez de filtre.": "Voeg een eerste bed toe of wijzig het filter.",
  "Essayez un autre filtre ou terme de recherche.": "Probeer een ander filter of zoekwoord.",
  "Planche disponible": "Beschikbaar bed",
  "Culture à préciser": "Gewas nog te bepalen",
  "Mis à jour": "Bijgewerkt",
  "Photo à ajouter": "Foto toevoegen",
  "Nom affiché": "Weergavenaam",
  "À propos": "Over mij",
  "Langue": "Taal",
  "Mot de passe actuel": "Huidig wachtwoord",
  "facultatif": "optioneel",
  "requis pour le modifier": "vereist om het te wijzigen",
  "Notre potager, ensemble": "Onze moestuin, samen",
  "Bienvenue dans votre espace ParcOS.": "Welkom in je ParcOS-omgeving.",
  "L’espace privé des membres pour observer, cultiver et partager.": "De privéruimte voor leden om te observeren, tuinieren en delen.",
  "Espace membres": "Ledenruimte",
  "Utilisez le nom d’utilisateur reçu lors de votre invitation.": "Gebruik de gebruikersnaam uit je uitnodiging.",
  "Pas encore de profil ? Un coordinateur peut vous remettre une invitation ParcOS.": "Nog geen profiel? Een coördinator kan je een ParcOS-uitnodiging geven.",
  "Journal": "Logboek",
  "Ajouter au journal": "Aan logboek toevoegen",
  "Le journal": "Het logboek",
  "Activité récente": "Recente activiteit",
  "Rien de consigné pour le moment": "Nog niets gelogd",
  "Travail fait": "Uitgevoerd werk",
  "À noter": "Opmerking",
  "Problème": "Probleem",
  "Récolte": "Oogst",
  "Photo": "Foto",
  "À vérifier": "Te controleren",
  "Disponible": "Beschikbaar",
  "Ça pousse": "In groei",
  "À récolter": "Te oogsten",
  "À nettoyer": "Op te ruimen",
  "Au repos": "In rust",
  "Chantier": "Werkdag",
  "Atelier": "Workshop",
  "Communauté": "Gemeenschap",
  "École": "School",
  "Coordination": "Coördinatie",
  "Saison": "Seizoen",
  "Brouillon": "Concept",
  "Publié": "Gepubliceerd",
  "Annulé": "Geannuleerd",
  "Terminé": "Voltooid",
  "À venir": "Binnenkort",
  "Mon compte": "Mijn account",
  "Vous n’êtes inscrit à aucun événement à venir.": "Je bent niet ingeschreven voor komende activiteiten.",
  "Votre rôle ou ce que vous aimez faire au potager…": "Je rol of wat je graag doet in de moestuin...",
  "Créer un lien valable 7 jours et partagez-le par votre canal habituel.": "Maak een link die 7 dagen geldig is en deel hem via je gebruikelijke kanaal.",
  "Profils": "Profielen",
  "Nouvel accès": "Nieuwe toegang",
  "Administration": "Beheer",
  "Fichier CSV": "CSV-bestand",
  "Traductions du contenu": "Inhoudsvertalingen",
  "Exporter les textes à traduire": "Te vertalen teksten exporteren",
  "Réimporter les traductions": "Vertalingen opnieuw importeren",
  "Fichier JSON traduit": "Vertaald JSON-bestand",
  "Télécharger le fichier horodaté": "Bestand met tijdstempel downloaden",
  "Les traductions ont été importées.": "De vertalingen zijn geïmporteerd.",
  "Changer de langue": "Taal wijzigen",
  "Ouvrir mon profil": "Mijn profiel openen",
  "Navigation principale": "Hoofdnavigatie",
  "Accueil et connexion": "Welkom en aanmelden",
  "Page Aujourd’hui": "Pagina Vandaag",
  "Événements": "Activiteiten",
  "Identité du jardin": "Tuinidentiteit",
  "Images de l’application": "App-afbeeldingen",
  "Image neutre": "Neutrale afbeelding",
  "Remplacer": "Vervangen",
  "Choisir une photo": "Foto kiezen",
  "Utiliser l’image neutre": "Neutrale afbeelding gebruiken",
  "Appuyez sur l'appareil photo pour ajouter ou changer votre photo.": "Tik op de camera om je foto toe te voegen of te wijzigen.",
};

Object.assign(uiTranslations.nl, {
  "Bienvenue dans": "Welkom in",
  "votre espace ParcOS.": "je ParcOS-omgeving.",
  "Votre place": "Jouw plek",
  "au potager.": "in de moestuin.",
  "Un nouvel accès,": "Nieuwe toegang,",
  "le même profil.": "hetzelfde profiel.",
  "au potager ?": "in de moestuin?",
  "Que se passe-t-il": "Wat gebeurt er",
  "Travail, observation, problème, récolte ou photo": "Werk, observatie, probleem, oogst of foto",
  "Sur le terrain": "Op het terrein",
  "Où ?": "Waar?",
  "En quelques mots": "In een paar woorden",
  "Qu’avez-vous fait ou vu ?": "Wat heb je gedaan of gezien?",
  "facultatif sauf pour une entrée Photo": "optioneel, behalve voor een foto-item",
  "Ajouté au journal.": "Toegevoegd aan het logboek.",
  "Ajouter cette récolte": "Deze oogst toevoegen",
  "Ajouter le tuto": "Tutorial toevoegen",
  "Ajouter une photo": "Foto toevoegen",
  "Ajoutez une photo.": "Voeg een foto toe.",
  "Ancienne note": "Oude notitie",
  "Aucun tuto lié à cette planche.": "Geen tutorial aan dit bed gekoppeld.",
  "Aucune activité enregistrée.": "Geen activiteit geregistreerd.",
  "Aucune culture renseignée": "Geen gewas opgegeven",
  "Aucune note pour le moment.": "Momenteel geen notities.",
  "Aucune récolte ajoutée pour le moment.": "Nog geen oogst toegevoegd.",
  "Ce rendez-vous est terminé.": "Deze activiteit is afgelopen.",
  "Ce rendez-vous n’aura pas lieu.": "Deze activiteit gaat niet door.",
  "Commentaire": "Opmerking",
  "Commentaires horodatés": "Notities met tijdstempel",
  "Consigne de récolte": "Oogstinstructie",
  "Culture": "Gewas",
  "Dernière consigne de récolte": "Laatste oogstinstructie",
  "Emplacement à préciser": "Locatie nog te bepalen",
  "Ex. 2 paniers de tomates": "Bijv. 2 manden tomaten",
  "Ex. À partager en priorité aujourd'hui.": "Bijv. Vandaag eerst delen.",
  "Ex. Désherbage terminé": "Bijv. Wieden voltooid",
  "Ex. Désherbage terminé, pucerons repérés…": "Bijv. Wieden voltooid, bladluizen gezien...",
  "Ex. Tailler les tomates": "Bijv. Tomaten snoeien",
  "Ex. Tomates": "Bijv. Tomaten",
  "Fermer": "Sluiten",
  "Fichier de traduction téléchargé.": "Vertaalbestand gedownload.",
  "Image de l’application enregistrée.": "App-afbeelding opgeslagen.",
  "Image neutre rétablie.": "Neutrale afbeelding hersteld.",
  "Image principale du tableau de bord.": "Hoofdafbeelding van het dashboard.",
  "Image utilisée par défaut dans l’agenda et les événements publics.": "Standaardafbeelding voor de agenda en openbare activiteiten.",
  "Import des traductions terminé": "Import van vertalingen voltooid",
  "Impossible d’exporter les traductions.": "De vertalingen konden niet worden geëxporteerd.",
  "invalides": "ongeldig",
  "Journal de la planche": "Logboek van het bed",
  "Lien YouTube": "YouTube-link",
  "Mise à jour": "Update",
  "Modifier la planche": "Bed bewerken",
  "Note": "Notitie",
  "Note du potager": "Notitie van de moestuin",
  "Note pour le journal": "Notitie voor het logboek",
  "Notes": "Notities",
  "obsolètes refusées": "verouderde geweigerd",
  "Photo de récolte": "Oogstfoto",
  "Photos et partages": "Foto's en delen",
  "Pour la trouver": "Zo vind je het",
  "Pourquoi cette vidéo est utile ici ?": "Waarom is deze video hier nuttig?",
  "Quantité récoltée": "Geoogste hoeveelheid",
  "Récolte partagée": "Gedeelde oogst",
  "Récoltes": "Oogsten",
  "Repère sur place": "Herkenningspunt ter plaatse",
  "Savoir-faire": "Knowhow",
  "Secteur": "Zone",
  "traductions importées": "vertalingen geïmporteerd",
  "Tutos vidéo": "Videotutorials",
  "Variété": "Variëteit",
  "vides": "leeg",
  "Visible avant la connexion et sur les invitations.": "Zichtbaar vóór het aanmelden en op uitnodigingen.",
  "Visible uniquement par l’équipe de coordination.": "Alleen zichtbaar voor het coördinatieteam.",
  "Ajouter ou changer ma photo": "Mijn foto toevoegen of wijzigen",
  "(requis pour le modifier)": "(vereist om het te wijzigen)",
  "(facultatif)": "(optioneel)",
  "Créez un lien valable 7 jours et partagez-le par votre canal habituel.": "Maak een link die 7 dagen geldig is en deel hem via je gebruikelijke kanaal.",
  "Téléchargez un fichier horodaté avec uniquement les textes manquants ou devenus obsolètes. Faites remplir le champ": "Download een bestand met tijdstempel met alleen ontbrekende of verouderde teksten. Laat het veld",
  "dans ChatGPT sans modifier les autres champs, puis réimportez le même fichier.": "in ChatGPT invullen zonder de andere velden te wijzigen en importeer daarna hetzelfde bestand opnieuw.",
  "Import CSV exporté depuis Excel. Les lignes acceptées utilisent la colonne entity: area, bed, event ou member.": "Importeer een CSV-bestand uit Excel. Geldige rijen gebruiken de kolom entity: area, bed, event of member.",
});

Object.assign(uiTranslations.en, {
  "Bienvenue dans": "Welcome to",
  "votre espace ParcOS.": "your ParcOS space.",
  "Votre place": "Your place",
  "au potager.": "in the garden.",
  "Un nouvel accès,": "New access,",
  "le même profil.": "the same profile.",
  "Ajouter ou changer ma photo": "Add or change my photo",
  "(requis pour le modifier)": "(required to change it)",
  "(facultatif)": "(optional)",
  "Créez un lien valable 7 jours et partagez-le par votre canal habituel.": "Create a link valid for 7 days and share it through your usual channel.",
  "Téléchargez un fichier horodaté avec uniquement les textes manquants ou devenus obsolètes. Faites remplir le champ": "Download a timestamped file containing only missing or stale text. Have ChatGPT fill the",
  "dans ChatGPT sans modifier les autres champs, puis réimportez le même fichier.": "field without changing the other fields, then import the same file again.",
  "Import CSV exporté depuis Excel. Les lignes acceptées utilisent la colonne entity: area, bed, event ou member.": "Import a CSV exported from Excel. Accepted rows use the entity column: area, bed, event or member.",
});

function currentLocale() {
  const preferred = state.member?.preferredLocale || state.locale;
  return supportedLocales.includes(preferred) ? preferred : "fr";
}

function translationLocale() {
  return currentLocale();
}

function t(fr, en, nl) {
  const locale = translationLocale();
  if (locale === "fr") return fr;
  if (locale === "en") return en ?? uiTranslations.en?.[fr] ?? fr;
  return nl ?? uiTranslations.nl?.[fr] ?? fr;
}

function applyTranslations(root = document) {
  const translations = uiTranslations[translationLocale()];
  document.documentElement.lang = currentLocale();
  if (!translations) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const trimmed = node.nodeValue.trim();
    const text = trimmed.replace(/\s+/g, " ");
    if (translations[text]) node.nodeValue = node.nodeValue.replace(trimmed, translations[text]);
  }
  for (const attribute of ["placeholder", "aria-label", "title"]) {
    root.querySelectorAll?.(`[${attribute}]`).forEach((element) => {
      const key = element.getAttribute(attribute)?.trim().replace(/\s+/g, " ");
      const translated = translations[key];
      if (translated) element.setAttribute(attribute, translated);
    });
  }
}

function dateLocaleTag() {
  return localeDateTags[currentLocale()] || localeDateTags.fr;
}

function nextLocale() {
  const index = supportedLocales.indexOf(currentLocale());
  return supportedLocales[(index + 1) % supportedLocales.length];
}

function languageToggleLabel() {
  return localeLabels[currentLocale()];
}

function genericPerson() {
  return genericPeople[currentLocale()] || genericPeople.fr;
}

function appRootUrl() {
  return new URL("/", location.href).toString();
}

function brandMarkup(title = "ParcOS", subtitle = state.parcName) {
  return `<div class="auth-brand"><span class="brand-mark">P</span><span><strong>${escapeHtml(title)}</strong><small>${escapeHtml(subtitle || "Jardin partagé")}</small></span></div>`;
}

function brandingImage(kind, className) {
  const url = state.branding[kind];
  return url ? `<img class="${className}" src="${escapeHtml(url)}" alt="">` : "";
}

const statusMeta = {
  unknown: { label: "À vérifier", tone: "unknown" },
  ready: { label: "Disponible", tone: "ready" },
  growing: { label: "Ça pousse", tone: "growing" },
  harvest: { label: "À récolter", tone: "harvest" },
  clear: { label: "À nettoyer", tone: "clear" },
  winter: { label: "Au repos", tone: "winter" },
};

const roleLabels = { member: "Membre", coordinator: "Coordinateur", admin: "Administrateur" };
const eventTypeMeta = {
  work: { label: "Chantier", icon: "♧" },
  workshop: { label: "Atelier", icon: "✦" },
  community: { label: "Communauté", icon: "☕" },
  school: { label: "École", icon: "⌂" },
  planning: { label: "Coordination", icon: "◇" },
  milestone: { label: "Saison", icon: "◌" },
};
const eventStateLabels = { draft: "Brouillon", published: "Publié", cancelled: "Annulé", completed: "Terminé" };

const logTypeMeta = {
  work: { fr: "Travail fait", en: "Work done", icon: "&#10003;" },
  watering: { fr: "Arrosage", en: "Watering", nl: "Water geven", icon: "&#128167;" },
  weeding: { fr: "Désherbage", en: "Weeding", nl: "Wieden", icon: "&#10022;" },
  clearing: { fr: "Nettoyage", en: "Clearing", nl: "Ruimen", icon: "&#8634;" },
  planting: { fr: "Plantation", en: "Planting", nl: "Planten", icon: "&#10048;" },
  mulching: { fr: "Paillage", en: "Mulching", nl: "Mulchen", icon: "&#9782;" },
  pruning: { fr: "Taille", en: "Pruning", nl: "Snoeien", icon: "&#9986;" },
  observation: { fr: "À noter", en: "Note", icon: "&#9673;" },
  problem: { fr: "Problème", en: "Problem", icon: "!" },
  harvest: { fr: "Récolte", en: "Harvest", icon: "&#10047;" },
  photo: { fr: "Photo", en: "Photo", icon: cameraIcon() },
};

const bedQuickActionTypes = ["watering", "weeding", "clearing", "planting", "mulching", "pruning"];

const localizedStatusLabels = {
  unknown: { fr: statusMeta.unknown.label, en: "To check" },
  ready: { fr: statusMeta.ready.label, en: "Available" },
  growing: { fr: statusMeta.growing.label, en: "Growing" },
  harvest: { fr: statusMeta.harvest.label, en: "Ready to harvest" },
  clear: { fr: statusMeta.clear.label, en: "To clear" },
  winter: { fr: statusMeta.winter.label, en: "Resting" },
};

function statusMetaFor(status) {
  const meta = statusMeta[status] || statusMeta.unknown;
  const label = localizedStatusLabels[status] || localizedStatusLabels.unknown;
  return { ...meta, label: t(label.fr, label.en) };
}

const localizedRoleLabels = {
  member: { fr: roleLabels.member, en: "Member" },
  coordinator: { fr: roleLabels.coordinator, en: "Coordinator" },
  admin: { fr: roleLabels.admin, en: "Administrator" },
};

function roleLabel(role) {
  const label = localizedRoleLabels[role] || localizedRoleLabels.member;
  return t(label.fr, label.en);
}

const localizedEventTypeLabels = {
  work: { fr: eventTypeMeta.work.label, en: "Workday" },
  workshop: { fr: eventTypeMeta.workshop.label, en: "Workshop" },
  community: { fr: eventTypeMeta.community.label, en: "Community" },
  school: { fr: eventTypeMeta.school.label, en: "School" },
  planning: { fr: eventTypeMeta.planning.label, en: "Coordination" },
  milestone: { fr: eventTypeMeta.milestone.label, en: "Season" },
};

function eventTypeMetaFor(type) {
  const meta = eventTypeMeta[type] || eventTypeMeta.work;
  const label = localizedEventTypeLabels[type] || localizedEventTypeLabels.work;
  return { ...meta, label: t(label.fr, label.en) };
}

const localizedEventStateLabels = {
  draft: { fr: eventStateLabels.draft, en: "Draft" },
  published: { fr: eventStateLabels.published, en: "Published" },
  cancelled: { fr: eventStateLabels.cancelled, en: "Cancelled" },
  completed: { fr: eventStateLabels.completed, en: "Completed" },
};

function eventStateLabel(state) {
  const label = localizedEventStateLabels[state] || localizedEventStateLabels.published;
  return t(label.fr, label.en);
}

function eventCoverUrl(event) {
  return state.branding.event;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
  })[character]);
}

function formatDate(value, options = { day: "numeric", month: "short" }) {
  return value ? new Intl.DateTimeFormat(dateLocaleTag(), options).format(new Date(value)) : "—";
}

function formatEventDate(value, options = { weekday: "long", day: "numeric", month: "long" }) {
  return new Intl.DateTimeFormat(dateLocaleTag(), options).format(new Date(value));
}

function formatTime(value) {
  return new Intl.DateTimeFormat(dateLocaleTag(), { hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function formatDateTime(value) {
  return new Intl.DateTimeFormat(dateLocaleTag(), {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function datetimeLocalValue(value) {
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function relativeDate(value) {
  if (!value) return { fr: "Jamais", nl: "Nooit", en: "Never" }[currentLocale()];
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86400_000);
  if (currentLocale() === "en") {
    if (days <= 0) return "Today";
    if (days === 1) return "Yesterday";
    if (days < 7) return `${days} days ago`;
  } else if (currentLocale() === "nl") {
    if (days <= 0) return "Vandaag";
    if (days === 1) return "Gisteren";
    if (days < 7) return `${days} dagen geleden`;
  } else {
    if (days <= 0) return "Aujourd’hui";
    if (days === 1) return "Hier";
    if (days < 7) return `Il y a ${days} jours`;
  }
  return formatDate(value, { day: "numeric", month: "short", year: "numeric" });
}

function initials(name) {
  return String(name ?? "P").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function avatarContent(member) {
  return member?.avatarUrl
    ? `<img src="${escapeHtml(member.avatarUrl)}" alt="" loading="lazy">`
    : escapeHtml(initials(member?.displayName));
}

function isCoordinator() {
  return ["coordinator", "admin"].includes(state.member?.role);
}

async function api(path, options = {}) {
  const headers = { "X-Parcos-Locale": currentLocale(), "X-Parcos-Time-Zone": Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(options.headers || {}) };
  if (options.body && !(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
  if (state.csrfToken && !["GET", "HEAD"].includes(options.method || "GET")) headers["X-CSRF-Token"] = state.csrfToken;
  const response = await fetch(path, { ...options, headers, credentials: "same-origin" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && !path.includes("/auth/login")) {
      state.member = null;
      state.csrfToken = null;
      renderLogin();
    }
    throw Object.assign(new Error(payload.error || "Une erreur est survenue."), {
      status: response.status, code: payload.code, field: payload.field,
    });
  }
  return payload;
}

function showToast(message) {
  toastRoot.innerHTML = `<div class="toast">${escapeHtml(message)}</div>`;
  window.setTimeout(() => { toastRoot.innerHTML = ""; }, 3200);
}

function renderLogin(error = "") {
  modalRoot.innerHTML = "";
  app.innerHTML = `<main class="auth-page">
    <section class="auth-visual">
      ${brandingImage("login", "auth-visual-image")}
      ${brandMarkup()}
      <div><p class="eyebrow light">Notre potager, ensemble</p><h1>Bienvenue dans<br>votre espace ParcOS.</h1><p>L’espace privé des membres pour observer, cultiver et partager.</p></div>
    </section>
    <section class="auth-panel">
      <div class="auth-form-wrap">
        <p class="eyebrow">Espace membres</p><h2>Se connecter</h2>
        <p class="muted">Utilisez le nom d’utilisateur reçu lors de votre invitation.</p>
        ${error ? `<div class="form-error">${escapeHtml(error)}</div>` : ""}
        <form id="login-form" class="form-stack">
          <label>Nom d’utilisateur<input name="username" autocomplete="username" required autofocus></label>
          <label>Mot de passe<input name="password" type="password" autocomplete="current-password" required></label>
          <button class="button primary" type="submit">Entrer dans le potager</button>
        </form>
        ${state.publicSite.enabled ? `<a class="button ghost public-site-link" href="/public">${t("Découvrir le parc et les événements publics", "Explore the park and public events", "Ontdek het park en de openbare evenementen")}</a>` : ""}
        <p class="auth-help">Pas encore de profil ? Un coordinateur peut vous remettre une invitation ParcOS.</p>
      </div>
    </section>
  </main>`;
  document.querySelector("#login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector("button");
    button.disabled = true;
    try {
      const data = new FormData(event.currentTarget);
      const result = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ username: data.get("username"), password: data.get("password") }) });
      state.member = result.member;
      state.csrfToken = result.csrfToken;
      state.setupRequired = result.setupRequired;
      state.parcName = result.parcName;
      if (result.branding) state.branding = { ...state.branding, ...result.branding };
      if (state.setupRequired) return renderSetup();
      await Promise.all([loadAreas(), loadBeds(), loadEvents(), loadActivities(), loadFeed(), loadNotificationPreferences(), loadTasks(), loadMembers(), loadPublicSiteSettings(), loadSystemInfo()]);
      renderApp();
      const linkedEventId = Number(new URLSearchParams(location.search).get("event"));
      if (linkedEventId) openEvent(linkedEventId);
    } catch (loginError) {
      renderLogin(loginError.message);
    }
  });
}

function renderSetup(error = "") {
  modalRoot.innerHTML = "";
  const areaRow = (index, name = "", prefix = "") => `<div class="setup-area" data-setup-area>
    <label>Nom du lieu<input name="areaName" maxlength="100" required placeholder="Ex. Grand potager" value="${escapeHtml(name)}"></label>
    <label>Préfixe<input name="areaPrefix" maxlength="6" required pattern="[A-Za-z0-9]{2,6}" placeholder="GP" value="${escapeHtml(prefix)}"></label>
    <label class="setup-access"><input name="membersCanAccess" type="checkbox" checked> Visible par les membres</label>
    ${index ? '<button type="button" class="text-link remove-setup-area">Retirer</button>' : ""}
  </div>`;
  app.innerHTML = `<main class="auth-page setup-page"><section class="auth-visual">${brandingImage("login", "auth-visual-image")}<div class="auth-brand"><span class="brand-mark">P</span><span><strong>ParcOS</strong><small>Configuration initiale</small></span></div><div><p class="eyebrow light">Bienvenue, admin</p><h1>Commençons par<br>votre terrain.</h1><p>Ces informations structurent les lieux, planches et droits d’accès de votre installation.</p></div></section>
    <section class="auth-panel"><div class="auth-form-wrap setup-wrap"><p class="eyebrow">Étape unique</p><h2>Quel parc gérez-vous ?</h2>${error ? `<div class="form-error">${escapeHtml(error)}</div>` : ""}
      <form id="setup-form" class="form-stack"><label>Nom du parc<input name="parcName" maxlength="100" required autofocus placeholder="Ex. Parc des Tilleuls"></label><fieldset><legend>Lieux et zones à gérer</legend><div id="setup-areas">${areaRow(0)}</div><button type="button" class="button ghost" id="add-setup-area">+ Ajouter un lieu</button></fieldset><button class="button primary" type="submit">Créer mon espace ParcOS</button></form>
    </div></section></main>`;
  const areasRoot = document.querySelector("#setup-areas");
  document.querySelector("#add-setup-area").addEventListener("click", () => {
    if (areasRoot.children.length >= 20) return showToast("Maximum 20 lieux lors de la configuration.");
    areasRoot.insertAdjacentHTML("beforeend", areaRow(areasRoot.children.length));
  });
  areasRoot.addEventListener("click", (event) => {
    if (event.target.matches(".remove-setup-area")) event.target.closest("[data-setup-area]").remove();
  });
  document.querySelector("#setup-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      const areas = [...areasRoot.querySelectorAll("[data-setup-area]")].map((row) => ({
        name: row.querySelector("[name=areaName]").value,
        codePrefix: row.querySelector("[name=areaPrefix]").value,
        membersCanAccess: row.querySelector("[name=membersCanAccess]").checked,
      }));
      const result = await api("/api/setup", { method: "POST", body: JSON.stringify({ parcName: new FormData(event.currentTarget).get("parcName"), areas }) });
      state.setupRequired = result.setupRequired;
      state.parcName = result.parcName;
      await Promise.all([loadAreas(), loadBeds(), loadEvents(), loadActivities(), loadFeed(), loadNotificationPreferences(), loadTasks(), loadMembers(), loadPublicSiteSettings(), loadSystemInfo()]);
      renderApp();
      showToast("Votre espace ParcOS est prêt.");
    } catch (setupError) {
      renderSetup(setupError.message);
    }
  });
}

function renderInvite(token, error = "") {
  const sample = genericPerson();
  modalRoot.innerHTML = "";
  app.innerHTML = `<main class="auth-page invitation-page">
    <section class="auth-visual invitation-visual">
      ${brandingImage("login", "auth-visual-image")}
      ${brandMarkup()}
      <div><p class="eyebrow light">Invitation personnelle</p><h1>Votre place<br>au potager.</h1><p>Créez votre profil privé ParcOS. Aucune adresse e-mail n’est demandée.</p></div>
    </section>
    <section class="auth-panel"><div class="auth-form-wrap">
      <p class="eyebrow">Nouveau membre</p><h2>Créer mon profil</h2>
      ${error ? `<div class="form-error">${escapeHtml(error)}</div>` : ""}
      <form id="invite-form" class="form-stack">
        <label>Votre nom<input name="displayName" autocomplete="name" required autofocus placeholder="Ex. ${escapeHtml(sample.displayName)}"></label>
        <label>Choisissez un nom d’utilisateur<input name="username" autocomplete="username" required minlength="3" placeholder="Ex. ${escapeHtml(sample.username)}"></label>
        <label>Choisissez un mot de passe<input name="password" type="password" autocomplete="new-password" required minlength="12"><small>12 caractères minimum. Un coordinateur pourra réinitialiser votre accès si nécessaire.</small></label>
        <button class="button primary" type="submit">Créer mon profil</button>
      </form>
    </div></section>
  </main>`;
  document.querySelector("#invite-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      const result = await api("/api/invites/redeem", { method: "POST", body: JSON.stringify({ token, displayName: data.get("displayName"), username: data.get("username"), password: data.get("password") }) });
      state.member = result.member;
      state.csrfToken = result.csrfToken;
      window.location.replace(appRootUrl());
    } catch (inviteError) {
      renderInvite(token, inviteError.message);
    }
  });
}

function renderReset(token, error = "") {
  modalRoot.innerHTML = "";
  app.innerHTML = `<main class="auth-page invitation-page">
    <section class="auth-visual invitation-visual">${brandingImage("login", "auth-visual-image")}${brandMarkup()}<div><p class="eyebrow light">Récupération du profil</p><h1>Un nouvel accès,<br>le même profil.</h1><p>Choisissez un nouveau mot de passe. Ce lien ne peut être utilisé qu’une fois.</p></div></section>
    <section class="auth-panel"><div class="auth-form-wrap"><p class="eyebrow">Accès ParcOS</p><h2>Nouveau mot de passe</h2>${error ? `<div class="form-error">${escapeHtml(error)}</div>` : ""}<form id="reset-form" class="form-stack"><label>Nouveau mot de passe<input name="password" type="password" autocomplete="new-password" minlength="12" required><small>12 caractères minimum.</small></label><button class="button primary" type="submit">Retrouver mon profil</button></form></div></section>
  </main>`;
  document.querySelector("#reset-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const password = new FormData(event.currentTarget).get("password");
      const result = await api("/api/access/reset", { method: "POST", body: JSON.stringify({ token, password }) });
      state.member = result.member;
      state.csrfToken = result.csrfToken;
      history.replaceState({}, "", "/");
      await Promise.all([loadAreas(), loadBeds(), loadEvents(), loadActivities(), loadFeed(), loadNotificationPreferences(), loadTasks(), loadMembers(), loadPublicSiteSettings(), loadSystemInfo()]);
      renderApp();
      showToast("Votre accès a été renouvelé.");
    } catch (resetError) {
      renderReset(token, resetError.message);
    }
  });
}

function setPublicEventStructuredData(events) {
  document.querySelector("#public-event-structured-data")?.remove();
  if (!events.length) return;
  const script = document.createElement("script");
  script.id = "public-event-structured-data";
  script.type = "application/ld+json";
  script.textContent = JSON.stringify(events.map((event) => ({
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    description: event.description || undefined,
    startDate: event.startsAt,
    endDate: event.endsAt,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: { "@type": "Place", name: event.location },
    url: new URL(`/public?event=${event.id}`, location.origin).toString(),
    organizer: { "@type": "Organization", name: state.parcName },
  })));
  document.head.append(script);
}

function publicEventListingCard(event) {
  const meta = eventTypeMetaFor(event.type);
  const capacity = event.spotsRemaining === null
    ? t("Inscription ouverte", "Registration open", "Inschrijving open")
    : t(`${event.spotsRemaining} place${event.spotsRemaining === 1 ? "" : "s"} restante${event.spotsRemaining === 1 ? "" : "s"}`, `${event.spotsRemaining} spot${event.spotsRemaining === 1 ? "" : "s"} left`, `${event.spotsRemaining} plaats${event.spotsRemaining === 1 ? "" : "en"} vrij`);
  return `<article class="public-event-card">
    <div class="public-event-date"><strong>${escapeHtml(formatDate(event.startsAt, { day: "2-digit" }))}</strong><span>${escapeHtml(formatDate(event.startsAt, { month: "short" }))}</span></div>
    <div><p class="eyebrow">${escapeHtml(meta.label)}</p><h3>${escapeHtml(event.title)}</h3><p>${escapeHtml(formatTime(event.startsAt))} · ${escapeHtml(event.location)}</p><small>${escapeHtml(capacity)}</small></div>
    <a class="button secondary" href="/public?event=${event.id}">${t("Voir et s’inscrire", "View and register", "Bekijken en inschrijven")}</a>
  </article>`;
}

async function renderPublicSite() {
  const result = await api("/api/public/site");
  state.publicSite = { ...state.publicSite, ...result.site };
  if (result.site.parcName) state.parcName = result.site.parcName;
  const events = result.events || [];
  if (!result.site.enabled) {
    document.title = "ParcOS";
    app.innerHTML = `<main class="public-site unavailable"><section class="public-site-header">${brandMarkup("ParcOS", t("Page publique", "Public page", "Publieke pagina"))}<a class="button ghost" href="/">${t("Espace membres", "Member sign-in", "Ledenlogin")}</a></section><section class="public-empty"><span class="brand-mark">P</span><p class="eyebrow">${t("Publication désactivée", "Publishing is off", "Publicatie uitgeschakeld")}</p><h1>${t("Rien n’est public pour le moment.", "Nothing is public yet.", "Er is nog niets openbaar.")}</h1><p>${t("Les événements, textes et photos restent privés tant qu’un administrateur ne les publie pas explicitement.", "Events, text, and photos stay private until an administrator explicitly publishes them.", "Evenementen, teksten en foto's blijven privé totdat een beheerder ze uitdrukkelijk publiceert.")}</p></section></main>`;
    applyTranslations(app);
    return;
  }
  document.title = `${result.site.title || result.site.parcName} · ParcOS`;
  const philosophy = result.site.philosophy
    ? `<div class="public-philosophy-copy">${escapeHtml(result.site.philosophy).replace(/\r?\n/g, "<br>")}</div>`
    : `<p class="muted">${t("Notre histoire sera bientôt racontée ici.", "Our story will be shared here soon.", "Ons verhaal verschijnt hier binnenkort.")}</p>`;
  app.innerHTML = `<main class="public-site">
    <header class="public-site-header">${brandMarkup("ParcOS", result.site.parcName)}<nav><button class="language-toggle" id="public-language-toggle" type="button">${languageToggleLabel()}</button><a class="button ghost" href="/">${t("Espace membres", "Member sign-in", "Ledenlogin")}</a></nav></header>
    <section class="public-site-hero ${result.site.photoUrl ? "has-photo" : ""}">${result.site.photoUrl ? `<img src="${escapeHtml(result.site.photoUrl)}" alt="">` : ""}<div><p class="eyebrow light">${t("Parc et potager partagé", "Community park and garden", "Gemeenschappelijk park en moestuin")}</p><h1>${escapeHtml(result.site.title || result.site.parcName)}</h1><a class="button light" href="#events">${t("Découvrir les événements", "Explore events", "Ontdek de evenementen")}</a></div></section>
    <section class="public-philosophy"><div><p class="eyebrow">${t("Pourquoi nous cultivons", "Why we grow", "Waarom we tuinieren")}</p><h2>${t("Un jardin vivant, ensemble.", "A living garden, together.", "Samen een levende tuin.")}</h2></div>${philosophy}</section>
    <section class="public-events-section" id="events"><div class="section-heading"><div><p class="eyebrow">${t("Ouvert à toutes et tous", "Open to everyone", "Open voor iedereen")}</p><h2>${t("Prochains événements", "Upcoming events", "Komende evenementen")}</h2></div><span class="count-pill">${events.length}</span></div>
      <div class="public-event-list">${events.length ? events.map(publicEventListingCard).join("") : `<div class="empty-state"><strong>${t("Aucun événement public à venir", "No upcoming public events", "Geen openbare evenementen gepland")}</strong><p>${t("Revenez bientôt pour découvrir les prochaines rencontres.", "Check back soon for future gatherings.", "Kom binnenkort terug voor nieuwe activiteiten.")}</p></div>`}</div>
    </section>
    <footer class="public-site-footer"><span>ParcOS</span><a href="/">${t("Connexion des membres", "Member sign-in", "Ledenlogin")}</a></footer>
  </main>`;
  document.querySelector("#public-language-toggle")?.addEventListener("click", () => {
    state.locale = nextLocale();
    localStorage.setItem("parcos_locale", state.locale);
    renderPublicSite();
  });
  setPublicEventStructuredData(events);
  applyTranslations(app);
}

async function renderPublicEvent(id, error = "") {
  try {
    if (!state.publicEvent || state.publicEvent.event.id !== id) state.publicEvent = await api(`/api/public/events/${id}`);
  } catch (loadError) {
    app.innerHTML = `<main class="auth-page"><section class="auth-visual">${brandingImage("public", "auth-visual-image")}${brandMarkup("ParcOS", t("Page publique", "Public page", "Publieke pagina"))}<div><p class="eyebrow light">${t("Rendez-vous public", "Public event", "Openbaar evenement")}</p><h1>${t("Événement introuvable.", "Event not found.", "Evenement niet gevonden.")}</h1><p>${t("Ce lien est peut-être expiré ou réservé aux membres.", "This link may have expired or be members-only.", "Deze link is mogelijk verlopen of alleen voor leden.")}</p></div></section><section class="auth-panel"><div class="auth-form-wrap"><a class="button primary" href="/public">${t("Retour à la page publique", "Back to public page", "Terug naar de publieke pagina")}</a></div></section></main>`;
    applyTranslations(app);
    return;
  }
  const { event } = state.publicEvent;
  const registration = { adults: 1, teenagers: 0, children: 0, youngChildren: 0 };
  const capacity = event.capacity === null ? `${event.attendeeCount} participant${event.attendeeCount === 1 ? "" : "s"}` : `${event.attendeeCount}/${event.capacity} participants`;
  document.title = `${event.title} · ${state.parcName}`;
  app.innerHTML = `<main class="auth-page public-event-page">
    <section class="auth-visual invitation-visual">${brandingImage("public", "auth-visual-image")}${brandMarkup("ParcOS", state.parcName)}<div><p class="eyebrow light">${t("Rendez-vous public", "Public event", "Openbaar evenement")}</p><h1>${escapeHtml(event.title)}</h1><p><time datetime="${escapeHtml(event.startsAt)}">${escapeHtml(formatEventDate(event.startsAt))} ${t("à", "at", "om")} ${escapeHtml(formatTime(event.startsAt))}</time> · ${escapeHtml(event.location)}</p></div></section>
    <section class="auth-panel"><div class="auth-form-wrap">
      <div class="public-toolbar"><a href="/public">${t("Tous les événements", "All events", "Alle evenementen")}</a><button class="language-toggle" id="public-language-toggle" type="button">${languageToggleLabel()}</button></div>
      <p class="eyebrow">${t("Inscription publique", "Public registration", "Openbare inschrijving")}</p><h2>${t("Je participe", "I will attend", "Ik neem deel")}</h2>
      <p class="muted">${escapeHtml(capacity)}. ${escapeHtml(event.description || t("Inscrivez votre groupe pour aider l’équipe à préparer l’accueil.", "Register your group to help the team prepare.", "Schrijf je groep in zodat het team zich kan voorbereiden."))}</p>
      ${event.accessibilityNote ? `<div class="event-note accessibility"><small>${t("Accessibilité", "Accessibility", "Toegankelijkheid")}</small><p>${escapeHtml(event.accessibilityNote)}</p></div>` : ""}
      ${event.preparationNote ? `<div class="event-note"><small>${t("À prévoir", "What to bring", "Mee te brengen")}</small><p>${escapeHtml(event.preparationNote)}</p></div>` : ""}
      ${error ? `<div class="form-error">${escapeHtml(error)}</div>` : ""}
      <form id="public-registration-form" class="form-stack event-form">
        <label>${t("Votre nom", "Your name", "Uw naam")}<input name="guestName" autocomplete="name" required autofocus></label>
        <label>${t("Contact facultatif", "Optional contact", "Optioneel contact")}<input name="guestContact" autocomplete="email" placeholder="${t("E-mail ou téléphone", "Email or phone", "E-mail of telefoon")}"></label>
        <div class="registration-counts">${[["adults", t("Adultes", "Adults", "Volwassenen"), "18+"], ["teenagers", t("Ados", "Teenagers", "Tieners"), "13–17"], ["children", t("Enfants", "Children", "Kinderen"), "6–12"], ["youngChildren", t("Petits", "Little ones", "Kleintjes"), "0–5"]].map(([name, label, hint]) => `<label><span>${label}<small>${hint}</small></span><input name="${name}" type="number" min="0" max="20" value="${registration[name]}"></label>`).join("")}</div>
        <p class="privacy-note">${t("Vos coordonnées servent uniquement à gérer cette inscription. Elles ne sont jamais affichées publiquement.", "Your details are used only to manage this registration and are never displayed publicly.", "Uw gegevens worden alleen gebruikt voor deze inschrijving en nooit openbaar getoond.")}</p>
        <button class="button primary" type="submit">${t("Confirmer", "Confirm", "Bevestigen")}</button>
        <a class="button ghost" href="/api/public/events/${event.id}/calendar.ics" download>${t("Ajouter au calendrier", "Add to calendar", "Aan agenda toevoegen")}</a>
      </form>
    </div></section>
  </main>`;
  document.querySelector("#public-language-toggle").addEventListener("click", () => {
    state.locale = nextLocale();
    localStorage.setItem("parcos_locale", state.locale);
    state.publicEvent = null;
    renderPublicEvent(id);
  });
  document.querySelector("#public-registration-form").addEventListener("submit", async (submitEvent) => {
    submitEvent.preventDefault();
    const form = submitEvent.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    for (const key of ["adults", "teenagers", "children", "youngChildren"]) data[key] = Number(data[key]);
    form.querySelector("button[type=submit]").disabled = true;
    try {
      const result = await api(`/api/public/events/${id}/registration`, { method: "POST", body: JSON.stringify(data) });
      state.publicEvent = { event: result.event };
      showToast(result.status === "waitlisted" ? t("Inscription placée sur liste d’attente.", "Added to the waitlist.", "Op de wachtlijst geplaatst.") : t("Inscription confirmée.", "Registration confirmed.", "Inschrijving bevestigd."));
      renderPublicEvent(id);
    } catch (publicError) {
      renderPublicEvent(id, publicError.message);
    }
  });
  setPublicEventStructuredData([event]);
  applyTranslations(app);
}

function workspaceStorageKey() {
  return state.member?.id ? `parcos_workspace_${state.member.id}` : "parcos_workspace";
}

function saveWorkspaceChoice(workspace) {
  localStorage.setItem(workspaceStorageKey(), workspace);
  localStorage.setItem("parcos_workspace", workspace);
}

function activeWorkspace() {
  const allowed = availableWorkspaces(state.member?.role);
  const saved = localStorage.getItem(workspaceStorageKey()) || localStorage.getItem("parcos_workspace");
  return allowed.includes(saved) ? saved : "community";
}

function navItemActive(item, route) {
  if (!route || route.status !== "ok") return false;
  if (item.hash === route.canonicalHash) return true;
  if (item.id === route.id) return true;
  if (item.id === "admin-system" && route.handler === "admin" && (route.params?.section || "system") === "system") return true;
  if (item.id.startsWith("admin-") && route.handler === "admin" && item.id === `admin-${route.params?.section}`) return true;
  if (item.id === "recipes" && ["recipes", "recipe-detail", "recipe-contribute"].includes(route.id)) return true;
  return false;
}

function shell(content, route = null) {
  const allowed = availableWorkspaces(state.member.role);
  const workspace = activeWorkspace();
  const workspaces = {
    community: t("Communauté", "Community", "Gemeenschap"),
    contributor: t("Contribution", "Contributor", "Bijdragen"),
    coordinator: t("Coordination", "Coordinator", "Coördinatie"),
    administration: t("Administration", "Administration", "Beheer"),
  };
  const navItems = workspaceNavItems(workspace, state.member.role);
  const primaryItems = navItems.filter((item) => item.primary);
  const secondaryItems = navItems.filter((item) => !item.primary);
  const renderNavLink = (item) => {
    const active = navItemActive(item, route);
    const badge = item.id === "feed" && state.feedUnread
      ? `<em class="nav-pill-badge" aria-label="${state.feedUnread} ${t("nouveautés", "new items", "nieuwe items")}">${Math.min(state.feedUnread, 99)}</em>`
      : "";
    return `<a href="${item.hash}" class="nav-item ${active ? "active" : ""}" ${active ? 'aria-current="page"' : ""}><span>${escapeHtml(t(...item.labels))}</span>${badge}</a>`;
  };

  return `<div class="app-shell has-sidebar">
    <aside class="workspace-sidebar" aria-label="${t("Navigation de l’espace", "Workspace navigation", "Werkruimte-navigatie")}">
      <button class="brand-button sidebar-brand" data-route-hash="${defaultHashForWorkspace(workspace, state.member.role)}"><span class="brand-mark small">P</span><span><strong>ParcOS</strong><small>${escapeHtml(state.parcName)}</small></span></button>
      <div class="workspace-switcher" role="group" aria-label="${t("Espaces de travail", "Workspaces", "Werkruimtes")}">
        ${allowed.map((id) => `<button type="button" class="workspace-chip ${id === workspace ? "active" : ""}" data-workspace-pick="${id}" aria-pressed="${id === workspace}">${escapeHtml(workspaces[id])}</button>`).join("")}
      </div>
      <nav class="sidebar-nav" aria-label="${escapeHtml(workspaces[workspace])}">
        <div class="sidebar-group">${primaryItems.map(renderNavLink).join("")}</div>
        ${secondaryItems.length ? `<div class="sidebar-group secondary"><p class="sidebar-group-label">${t("Plus dans cet espace", "More in this workspace", "Meer in deze werkruimte")}</p>${secondaryItems.map(renderNavLink).join("")}</div>` : ""}
      </nav>
      <div class="sidebar-footer">
        <button class="button primary sidebar-quick-log" data-quick-log="true" type="button">+ ${t("Journal rapide", "Quick log", "Snel loggen")}</button>
      </div>
    </aside>

    <div class="app-main-column">
      <header class="topbar">
        <button class="brand-button mobile-brand" data-route-hash="${defaultHashForWorkspace(workspace, state.member.role)}"><span class="brand-mark small">P</span><span><strong>ParcOS</strong><small>${escapeHtml(state.parcName)}</small></span></button>
        <div class="topbar-workspace-mobile">
          <label class="sr-only" for="workspace-select">${t("Espace", "Workspace", "Werkruimte")}</label>
          <select id="workspace-select">${allowed.map((id) => `<option value="${id}" ${id === workspace ? "selected" : ""}>${escapeHtml(workspaces[id])}</option>`).join("")}</select>
        </div>
        <div class="topbar-actions">
          ${state.member.role === "admin" ? `<button class="admin-entry-button ${workspace === "administration" ? "active" : ""}" id="admin-entry" type="button">${t("Administration", "Administration", "Beheer")}</button>` : ""}
          <button class="language-toggle" id="language-toggle" type="button" aria-label="${t("Changer de langue", "Change language", "Taal wijzigen")}">${languageToggleLabel()}</button>
          <button class="avatar-button ${route?.handler === "profile" ? "active" : ""}" data-route-hash="#/profile" aria-label="${t("Ouvrir mon profil", "Open my profile", "Mijn profiel openen")}">${avatarContent(state.member)}</button>
        </div>
      </header>
      <main class="main-content">${content}</main>
    </div>

    ${state.mobileMoreOpen && secondaryItems.length ? `<div class="mobile-more-backdrop" data-close-more="true"><nav class="mobile-more-sheet" aria-label="${t("Autres destinations", "More destinations", "Meer bestemmingen")}"><div class="mobile-more-head"><strong>${escapeHtml(workspaces[workspace])}</strong><button type="button" class="button ghost compact-button" data-close-more="true">${t("Fermer", "Close", "Sluiten")}</button></div><div class="mobile-more-links">${secondaryItems.map(renderNavLink).join("")}</div></nav></div>` : ""}

    <nav class="mobile-nav" aria-label="${t("Navigation principale", "Main navigation", "Hoofdnavigatie")}">
      ${primaryItems.slice(0, 3).map((item) => {
        const active = navItemActive(item, route);
        const badge = item.id === "feed" && state.feedUnread ? `<em class="nav-notification-badge">${Math.min(state.feedUnread, 99)}</em>` : "";
        return `<a href="${item.hash}" class="mobile-nav-link ${active ? "active" : ""}" ${active ? 'aria-current="page"' : ""}><span>${escapeHtml(t(...item.labels))}</span>${badge}</a>`;
      }).join("")}
      <button class="mobile-nav-action" data-quick-log="true" type="button" aria-label="${t("Ajouter au journal", "Quick log", "Snel loggen")}"><span>+</span>${t("Journal", "Log", "Log")}</button>
      ${secondaryItems.length ? `<button class="mobile-nav-more ${state.mobileMoreOpen ? "active" : ""}" id="mobile-more-toggle" type="button" aria-expanded="${state.mobileMoreOpen}"><span>⋯</span>${t("Plus", "More", "Meer")}</button>` : ""}
    </nav>
  </div>`;
}

function navigateToHash(hash) {
  const target = hash.startsWith("#") ? hash : `#${hash}`;
  if (location.hash === target) {
    renderApp();
    return;
  }
  location.hash = target;
}

function renderRouteError(kind, route) {
  if (kind === "denied") {
    return `<section class="page profile-page"><div class="panel" role="alert"><p class="eyebrow">${t("Accès restreint", "Restricted access", "Beperkte toegang")}</p><h1>${t("Accès non autorisé", "Access denied", "Geen toegang")}</h1><p class="muted">${t("Votre rôle actuel ne permet pas d’ouvrir cette page. Les autorisations sont vérifiées côté serveur.", "Your current role cannot open this page. Permissions are enforced server-side.", "Uw huidige rol heeft geen toegang tot deze pagina. Rechten worden op de server gecontroleerd.")}</p><button class="button secondary" type="button" data-route-hash="${defaultHashForWorkspace(activeWorkspace(), state.member.role)}">${t("Retour à l’accueil", "Back to start", "Terug naar start")}</button></div></section>`;
  }
  return `<section class="page profile-page"><div class="panel" role="status"><p class="eyebrow">${t("Navigation", "Navigation", "Navigatie")}</p><h1>${t("Page introuvable", "Page not found", "Pagina niet gevonden")}</h1><p class="muted">${escapeHtml(route?.canonicalHash || "")}</p><button class="button secondary" type="button" data-route-hash="${defaultHashForWorkspace(activeWorkspace(), state.member.role)}">${t("Retour à l’accueil", "Back to start", "Terug naar start")}</button></div></section>`;
}

function renderApp() {
  if (!state.member) return renderLogin();
  if (state.setupRequired) return renderSetup();
  const route = resolveRoute(location.hash, state.member.role, activeWorkspace());
  if (route.status === "ok" && route.workspace && availableWorkspaces(state.member.role).includes(route.workspace)) {
    saveWorkspaceChoice(route.workspace);
  }
  if (route.status === "ok" && route.handler === "admin") {
    state.adminSection = route.params.section || "system";
    if ((state.adminSection === "system" || state.adminSection === "diagnostics") && state.systemInfo.status === "idle") {
      loadSystemInfo();
    }
  }
  const agHandlers = new Set(["catalogue", "catalogue-admin", "garden-plan", "batches", "occupancy", "operations", "suppliers"]);
  const isAg = route.status === "ok" && agHandlers.has(route.handler);
  const recipeHandlers = new Set(["recipes", "recipe-detail", "recipe-contribute", "recipe-review"]);
  const isRecipe = route.status === "ok" && recipeHandlers.has(route.handler);
  state.page = route.status === "ok" ? (route.handler === "admin" ? "management" : route.handler) : "error";
  let page = "";
  if (route.status !== "ok") {
    page = renderRouteError(route.status, route);
  } else if (isAg) {
    page = '<section id="agriculture-page" class="page agriculture-page"></section>';
  } else if (isRecipe) {
    page = '<section id="recipes-page" class="page operational-page"></section>';
  } else if (route.handler === "agenda") {
    page = renderAgenda();
  } else if (route.handler === "garden") {
    page = renderGarden();
  } else if (route.handler === "profile") {
    page = renderProfile();
  } else if (route.handler === "management" || route.handler === "admin") {
    page = renderManagement();
  } else if (route.handler === "feed") {
    page = renderCommunityFeed();
  } else if (route.handler === "coordinator-overview") {
    page = renderCoordinatorOverview();
  } else {
    page = renderContributorToday();
  }
  app.innerHTML = shell(page, route);
  bindShell();
  applyTranslations(app);
  const recipesRoot = document.querySelector("#recipes-page");
  if (isRecipe && recipesRoot) {
    mountRecipes(recipesRoot, {
      api,
      locale: currentLocale(),
      role: state.member.role,
      route,
      navigateToHash,
      showToast,
    });
  }
  const agricultureRoot = document.querySelector("#agriculture-page");
  if (isAg && agricultureRoot) {
    if (route.handler === "occupancy") {
      mountOccupancy(agricultureRoot, { api, t, escapeHtml, locale: currentLocale(), areas: state.areas });
    } else if (route.handler === "operations") {
      mountOperations(agricultureRoot, { api, t, escapeHtml, locale: currentLocale(), refreshTasks: loadTasks });
    } else if (route.handler === "suppliers") {
      mountSuppliers(agricultureRoot, { api, t, escapeHtml, locale: currentLocale() });
    } else if (route.handler === "garden-plan") {
      mountGarden(agricultureRoot, {
        api, t, escapeHtml, manage: isCoordinator(), areas: state.areas, beds: state.beds,
        bedId: route.params.bedId ?? null, openBed,
      });
    } else if (route.handler === "batches") {
      mountCultivation(agricultureRoot, {
        api, t, escapeHtml, locale: currentLocale(), manage: isCoordinator(), beds: state.beds,
        id: route.params.id ?? null, compressPhoto,
      });
    } else {
      mountCatalogue(agricultureRoot, {
        api, t, escapeHtml, locale: currentLocale(), manage: route.handler === "catalogue-admin",
        cropId: route.handler === "catalogue" ? route.params.cropId : null,
      });
    }
  }
}

window.addEventListener("hashchange", () => {
  if (state.member && location.pathname === "/") {
    state.mobileMoreOpen = false;
    modalRoot.replaceChildren();
    renderApp();
    document.querySelector("#agriculture-page")?.scrollIntoView();
  }
});

function renderCommunityFeed() {
  const nextEvent = state.events.find((event) => new Date(event.endsAt) >= new Date() && event.state === "published");
  const locale = dateLocaleTag();
  return `<section class="page today-page community-feed-page">
    <div class="welcome-row feed-welcome"><div><p class="eyebrow">${t("Communauté · Fil d’actualité", "Community · Newsfeed", "Gemeenschap · Nieuwsfeed")}</p><h1>${t("Le jardin en direct", "The garden live", "De tuin live")}</h1></div><span class="date-badge">${escapeHtml(new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" }).format(new Date()))}</span></div>
    ${renderFeedComposer()}
    <div class="feed-list">${state.feed.length ? state.feed.map(feedPostCard).join("") : `<div class="empty-state feed-empty"><strong>${t("La conversation commence ici.", "The conversation starts here.", "Het gesprek begint hier.")}</strong><p>${t("Partagez une nouvelle, une question ou une photo du jardin.", "Share an update, a question, or a garden photo.", "Deel een update, een vraag of een foto uit de tuin.")}</p></div>`}</div>
    <div class="section-heading"><div><p class="eyebrow">${t("Prochain rendez-vous", "Next gathering", "Volgende bijeenkomst")}</p><h2>${t("À l’agenda", "On the calendar", "Op de agenda")}</h2></div><a class="text-link" href="#/agenda">${t("Tout voir", "View all", "Alles bekijken")}</a></div>
    ${nextEvent ? compactEventCard(nextEvent) : `<div class="empty-state compact"><strong>${t("Rien de prévu pour le moment", "Nothing planned yet", "Nog niets gepland")}</strong><p>${t("Les prochains rendez-vous apparaîtront ici.", "Upcoming gatherings will appear here.", "Komende bijeenkomsten verschijnen hier.")}</p></div>`}
    <div class="button-row" style="margin-top:18px"><a class="button secondary" href="#/recipes">${t("Carnet de recettes", "Cookbook", "Kookboek")}</a><a class="button ghost" href="#/today">${t("Voir les tâches du jour", "Open contributor tasks", "Taken van vandaag bekijken")}</a></div>
  </section>`;
}

function renderContributorToday() {
  const harvest = state.beds.filter((bed) => bed.status === "harvest");
  const locale = dateLocaleTag();
  const assignedTasks = state.tasks.filter((task) => task.status === "claimed" && task.claimedBy?.id === state.member.id);
  const urgentTasks = state.tasks.filter((task) => task.status === "open" && task.priority === "urgent");
  const availableTasks = state.tasks.filter((task) => task.status === "open" && task.priority !== "urgent");
  const hasDailyTasks = assignedTasks.length || urgentTasks.length || availableTasks.length;
  return `<section class="page today-page contributor-today-page">
    <div class="welcome-row"><div><p class="eyebrow">${t("Contribution · Aujourd’hui", "Contributor · Today", "Bijdragen · Vandaag")}</p><h1>${t("Que faire au jardin ?", "What needs doing?", "Wat te doen in de tuin?")}</h1></div><span class="date-badge">${escapeHtml(new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" }).format(new Date()))}</span></div>
    <button class="quick-log-card" data-quick-log="true" type="button" style="margin-top:16px"><span>+</span><strong>${t("Journal rapide", "Quick log", "Snel loggen")}</strong><small>${t("Enregistrer un arrosage, semis, récolte ou observation", "Record watering, sowing, harvest, or observation", "Water geven, zaaien, oogst of observatie vastleggen")}</small></button>
    <div class="section-heading task-heading next-actions-heading"><div><p class="eyebrow">${t("Tâches", "Tasks", "Taken")}</p><h2>${t("Prochaines actions", "Next actions", "Volgende acties")}</h2></div>${isCoordinator() ? `<button class="button secondary compact-button" id="create-task" type="button">+ ${t("Tâche", "Task", "Taak")}</button>` : ""}</div>
    <div class="today-task-board">
      ${assignedTasks.length ? taskGroup(t("Mes tâches", "My tasks", "Mijn taken"), assignedTasks, "assigned") : ""}
      ${urgentTasks.length ? taskGroup(t("Urgent", "Urgent", "Dringend"), urgentTasks, "urgent") : ""}
      ${availableTasks.length ? taskGroup(t("Disponible", "Available", "Beschikbaar"), availableTasks, "available") : ""}
      ${!hasDailyTasks ? `<div class="empty-state compact"><strong>${t("Aucune tâche ouverte", "No open tasks", "Geen open taken")}</strong><p>${t("Le travail disponible apparaîtra ici.", "Available work will appear here.", "Beschikbaar werk verschijnt hier.")}</p></div>` : ""}
    </div>
    <div class="section-heading" style="margin-top:28px"><div><p class="eyebrow">${t("Sur le terrain", "In the field", "Op het terrein")}</p><h2>${t("Accès rapides", "Quick access", "Snelle toegang")}</h2></div></div>
    <div class="button-row"><a class="button secondary" href="#/garden">${t("Planches", "Garden beds", "Bedden")}</a><a class="button secondary" href="#/garden-plan">${t("Plan du jardin", "Garden map", "Tuinplan")}</a><a class="button ghost" href="#/batches">${t("Lots de culture", "Batches", "Teeltpartijen")}</a></div>
    ${harvest.length ? `<div class="section-heading compact" style="margin-top:24px"><div><p class="eyebrow">${t("Récolte ouverte", "Harvest open", "Oogst open")}</p><h2>${t("Prêt maintenant", "Ready now", "Nu klaar")}</h2></div></div><div class="mini-bed-list">${harvest.slice(0, 4).map(miniBed).join("")}</div>` : ""}
  </section>`;
}

function renderCoordinatorOverview() {
  const harvest = state.beds.filter((bed) => bed.status === "harvest");
  const attention = state.beds.filter((bed) => ["clear", "unknown"].includes(bed.status));
  const noPhoto = state.beds.filter((bed) => !bed.photoUrl).length;
  const openTasks = state.tasks.filter((task) => task.status === "open");
  const urgentTasks = openTasks.filter((task) => task.priority === "urgent");
  const nextEvent = state.events.find((event) => new Date(event.endsAt) >= new Date() && event.state === "published");
  const bedWord = (count) => t(`planche${count === 1 ? "" : "s"}`, `bed${count === 1 ? "" : "s"}`, `bed${count === 1 ? "" : "den"}`);
  const zoneWord = (count) => t(`zone${count === 1 ? "" : "s"}`, `zone${count === 1 ? "" : "s"}`, `zone${count === 1 ? "" : "s"}`);
  return `<section class="page operational-page coordinator-overview-page">
    <header class="ui-page-head"><div><p class="eyebrow">${t("Coordination · Vue d’ensemble", "Coordinator · Overview", "Coördinatie · Overzicht")}</p><h1>${t("État du potager", "Garden overview", "Overzicht van de tuin")}</h1></div>${isCoordinator() ? `<button class="button primary" id="create-task" type="button">+ ${t("Nouvelle tâche", "New task", "Nieuwe taak")}</button>` : ""}</header>
    <article class="hero-card home-garden-summary" style="margin-top:0">${brandingImage("today", "hero-card-image")}<div><span class="hero-kicker">${t("Synthèse réelle", "Live summary", "Actueel overzicht")}</span><h2>${harvest.length} ${bedWord(harvest.length)} ${t("à récolter", "ready to harvest", "te oogsten")}</h2><p>${attention.length} ${zoneWord(attention.length)} ${t(`demande${attention.length === 1 ? "" : "nt"} de l’attention.`, `${attention.length === 1 ? "needs" : "need"} attention.`, `${attention.length === 1 ? "heeft" : "hebben"} aandacht nodig.`)} · ${openTasks.length} ${t("tâches ouvertes", "open tasks", "open taken")} (${urgentTasks.length} ${t("urgentes", "urgent", "dringend")}).</p><a class="button light" href="#/occupancy">${t("Voir l’occupation", "View occupancy", "Bezetting bekijken")}</a></div></article>
    <div class="stat-grid">
      <button data-filter-link="harvest"><strong>${harvest.length}</strong><span>${t("À récolter", "To harvest", "Te oogsten")}</span></button>
      <button data-filter-link="ready"><strong>${state.beds.filter((bed) => bed.status === "ready").length}</strong><span>${t("Disponibles", "Available", "Beschikbaar")}</span></button>
      <button data-filter-link="clear"><strong>${attention.length}</strong><span>${t("À vérifier", "To check", "Na te kijken")}</span></button>
      <button data-filter-link="no-photo"><strong>${noPhoto}</strong><span>${t("Sans photo", "No photo", "Zonder foto")}</span></button>
    </div>
    <div class="section-heading"><div><p class="eyebrow">${t("Prochain rendez-vous", "Next gathering", "Volgende bijeenkomst")}</p><h2>${t("À l’agenda", "On the calendar", "Op de agenda")}</h2></div><a class="text-link" href="#/agenda">${t("Tout voir", "View all", "Alles bekijken")}</a></div>
    ${nextEvent ? compactEventCard(nextEvent) : `<div class="empty-state compact"><strong>${t("Rien de prévu pour le moment", "Nothing planned yet", "Nog niets gepland")}</strong></div>`}
    ${harvest.length ? `<div class="section-heading compact" style="margin-top:24px"><div><p class="eyebrow">${t("Récolte ouverte", "Harvest open", "Oogst open")}</p><h2>${t("Prêt maintenant", "Ready now", "Nu klaar")}</h2></div></div><div class="mini-bed-list">${harvest.slice(0, 6).map(miniBed).join("")}</div>` : ""}
  </section>`;
}

function renderFeedComposer() {
  const announcementOption = isCoordinator()
    ? `<option value="announcement">${t("Annonce", "Announcement", "Aankondiging")}</option>`
    : "";
  return `<section class="feed-composer panel" aria-labelledby="feed-composer-title">
    <div class="feed-composer-heading"><span class="avatar-button">${avatarContent(state.member)}</span><div><p class="eyebrow">${t("Fil du jardin", "Garden feed", "Tuinfeed")}</p><h2 id="feed-composer-title">${t("Partager avec le jardin", "Share with the garden", "Delen met de tuin")}</h2></div></div>
    ${state.feedUnread ? `<button class="feed-unread-button" id="mark-feed-read" type="button">${state.feedUnread} ${t("nouveautés · Marquer comme lues", "new items · Mark as read", "nieuwe items · Markeren als gelezen")}</button>` : ""}
    <form id="feed-composer-form" class="form-stack">
      <label class="sr-only" for="feed-body">${t("Votre publication", "Your post", "Uw bericht")}</label>
      <textarea id="feed-body" name="body" maxlength="4000" required placeholder="${t("Quoi de neuf au jardin ?", "What is happening in the garden?", "Wat gebeurt er in de tuin?")}"></textarea>
      <div class="feed-composer-actions"><label>${t("Type", "Type", "Type")}<select name="type"><option value="update">${t("Nouvelle", "Update", "Update")}</option><option value="question">${t("Question", "Question", "Vraag")}</option>${announcementOption}</select></label><label class="button secondary file-button feed-photo-button">${cameraIcon()}<span>${t("Photo", "Photo", "Foto")}</span><input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label><button class="button primary" type="submit">${t("Publier", "Post", "Plaatsen")}</button></div>
    </form>
  </section>`;
}

function feedTypeLabel(type) {
  if (type === "question") return t("Question", "Question", "Vraag");
  if (type === "announcement") return t("Annonce", "Announcement", "Aankondiging");
  return t("Nouvelle", "Update", "Update");
}

function feedAuthor(author) {
  return author || { displayName: t("Ancien membre", "Former member", "Voormalig lid"), avatarUrl: null };
}

function feedReplyCard(reply) {
  const author = feedAuthor(reply.author);
  return `<div class="feed-reply"><span class="avatar-button small-avatar">${avatarContent(author)}</span><div><div class="feed-reply-heading"><strong>${escapeHtml(author.displayName)}</strong><time datetime="${escapeHtml(reply.createdAt)}">${escapeHtml(relativeDate(reply.createdAt))}</time>${reply.canManage ? `<button type="button" class="feed-text-action" data-delete-feed-reply="${reply.id}">${t("Supprimer", "Delete", "Verwijderen")}</button>` : ""}</div><p>${escapeHtml(reply.body)}</p></div></div>`;
}

function feedPostCard(post) {
  const author = feedAuthor(post.author);
  return `<article class="feed-post ${post.type}" aria-labelledby="feed-post-${post.id}-author">
    <header class="feed-post-header"><span class="avatar-button">${avatarContent(author)}</span><div><strong id="feed-post-${post.id}-author">${escapeHtml(author.displayName)}</strong><small><span class="feed-type-pill">${escapeHtml(feedTypeLabel(post.type))}</span> · <time datetime="${escapeHtml(post.createdAt)}">${escapeHtml(relativeDate(post.createdAt))}</time></small></div>${post.canManage ? `<button type="button" class="feed-text-action" data-delete-feed-post="${post.id}">${t("Supprimer", "Delete", "Verwijderen")}</button>` : ""}</header>
    <p class="feed-post-body">${escapeHtml(post.body)}</p>
    ${post.imageUrl ? `<img class="feed-post-image" src="${escapeHtml(post.imageUrl)}" alt="${t("Photo partagée dans le fil du jardin", "Photo shared in the garden feed", "Foto gedeeld in de tuinfeed")}" loading="lazy">` : ""}
    <section class="feed-discussion" aria-label="${t("Discussion", "Discussion", "Discussie")}">
      ${post.replyCount > post.replies.length ? `<p class="feed-hidden-replies">${post.replyCount - post.replies.length} ${t("réponses plus anciennes ne sont pas affichées.", "older replies are not shown.", "oudere antwoorden worden niet getoond.")}</p>` : ""}
      <div class="feed-replies">${post.replies.length ? post.replies.map(feedReplyCard).join("") : `<p class="feed-no-replies">${t("Aucune réponse pour le moment.", "No replies yet.", "Nog geen antwoorden.")}</p>`}</div>
      <form class="feed-reply-form" data-feed-reply-form="${post.id}"><label class="sr-only" for="feed-reply-${post.id}">${t("Répondre", "Reply", "Antwoorden")}</label><input id="feed-reply-${post.id}" name="body" maxlength="2000" required placeholder="${t("Répondre…", "Reply…", "Antwoorden…")}"><button class="button secondary" type="submit">${t("Envoyer", "Send", "Versturen")}</button></form>
    </section>
  </article>`;
}

function taskGroup(label, tasks, kind) {
  return renderTaskGroup(label, tasks, kind, {
    requestedPage: state.taskPages[kind], t, escapeHtml, renderCard: taskCard,
  });
}

function taskCard(task) {
  const due = task.dueAt ? `<time datetime="${escapeHtml(task.dueAt)}">${escapeHtml(formatDate(task.dueAt, { day: "numeric", month: "short" }))}</time>` : "";
  const location = task.locationLabel ? `<span class="task-location">⌖ ${escapeHtml(task.locationLabel)}</span>` : `<span class="task-location">${t("Sans lieu", "No location", "Geen locatie")}</span>`;
  let action = "";
  if (task.status === "open") {
    action = `<button class="button task-action" type="button" data-task-action="claim" data-task-id="${task.id}">${t("Je m’en charge", "Claim", "Oppakken")}</button>`;
  } else if (task.status === "claimed" && task.claimedBy?.id === state.member.id) {
    action = `<button class="button task-action done" type="button" data-task-action="complete" data-task-id="${task.id}">${t("Terminer", "Complete", "Voltooien")}</button>`;
  } else if (task.claimedBy?.name) {
    action = `<span class="task-owner">${escapeHtml(task.claimedBy.name)}</span>`;
  }
  return `<article class="task-card ${task.priority === "urgent" ? "urgent" : ""}">
    <div class="task-card-copy"><div class="task-meta">${task.priority === "urgent" ? `<span class="urgent-pill">${t("Urgent", "Urgent", "Dringend")}</span>` : ""}${due}${location}</div><strong>${escapeHtml(task.title)}</strong>${task.description ? `<p>${escapeHtml(task.description)}</p>` : ""}
      ${task.cultivationBatchId ? `<a class="task-batch-link" href="#/batches/${escapeHtml(task.cultivationBatchId)}">${t("Voir le lot", "View batch", "Partij bekijken")}</a>` : ""}</div>${action}
  </article>`;
}

function recentActivityCard(activity) {
  const type = activity.type.startsWith("log_") ? activity.type.slice(4) : "observation";
  const meta = logTypeMeta[type] || logTypeMeta.observation;
  return `<button class="recent-activity" data-bed-id="${activity.bedId}"><span class="activity-type-icon">${meta.icon}</span><span><small>${escapeHtml(t(meta.fr, meta.en, meta.nl))} - ${escapeHtml(activity.bedCode || "")}</small><strong>${escapeHtml(activity.note)}</strong><em>${escapeHtml(activity.memberName)} - ${escapeHtml(relativeDate(activity.createdAt))}</em></span></button>`;
}

function compactEventCard(event) {
  const meta = eventTypeMetaFor(event.type);
  const registration = event.registration;
  const attendees = event.attendeeNames?.length ? `${event.attendeeNames.join(", ")}${event.attendeeOverflow ? ` +${event.attendeeOverflow}` : ""}` : t("Aucun inscrit", "No registrations");
  return `<button class="next-event-card" data-event-id="${event.id}">
    <span class="event-date-block"><strong>${escapeHtml(formatEventDate(event.startsAt, { day: "2-digit" }))}</strong><small>${escapeHtml(formatEventDate(event.startsAt, { month: "short" }))}</small></span>
    <span class="event-card-copy"><small>${escapeHtml(meta.label)} · ${escapeHtml(formatTime(event.startsAt))}</small><strong>${escapeHtml(event.title)}</strong><span>⌖ ${escapeHtml(event.location)}</span><em class="attendee-preview">${escapeHtml(attendees)}</em></span>
    ${registration && registration.status !== "cancelled" ? `<span class="registration-dot ${registration.status}">${registration.status === "waitlisted" ? t("En attente", "Waitlisted") : t("Inscrit", "Going")}</span>` : '<b>›</b>'}
  </button>`;
}

function startOfDay(value) {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

function startOfWeek(value) {
  const date = startOfDay(value);
  const mondayOffset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - mondayOffset);
  return date;
}

function addDays(value, amount) {
  const date = new Date(value);
  date.setDate(date.getDate() + amount);
  return date;
}

function localDateKey(value) {
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function calendarRange() {
  const selected = startOfDay(state.calendarDate);
  if (state.calendarView === "day") return { start: selected, end: addDays(selected, 1) };
  if (state.calendarView === "week") {
    const start = startOfWeek(selected);
    return { start, end: addDays(start, 7) };
  }
  const start = new Date(selected.getFullYear(), selected.getMonth(), 1);
  return { start, end: new Date(selected.getFullYear(), selected.getMonth() + 1, 1) };
}

function calendarRangeLabel() {
  const { start, end } = calendarRange();
  if (state.calendarView === "day") return formatEventDate(start, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  if (state.calendarView === "week") {
    const lastDay = addDays(end, -1);
    return `Semaine du ${formatEventDate(start, { day: "numeric", month: "short" })} au ${formatEventDate(lastDay, { day: "numeric", month: "short" })}`;
  }
  return formatEventDate(start, { month: "long", year: "numeric" });
}

function renderMonthCalendar() {
  const selected = startOfDay(state.calendarDate);
  const monthStart = new Date(selected.getFullYear(), selected.getMonth(), 1);
  const gridStart = startOfWeek(monthStart);
  const monthEnd = new Date(selected.getFullYear(), selected.getMonth() + 1, 1);
  const lastWeekEnd = addDays(startOfWeek(monthEnd), 7);
  const cellCount = Math.round((lastWeekEnd - gridStart) / 86400_000);
  const todayKey = localDateKey(new Date());
  const selectedKey = localDateKey(selected);
  const selectedRange = calendarRange();
  const eventCounts = new Map();
  for (const event of state.events) {
    const key = localDateKey(event.startsAt);
    eventCounts.set(key, (eventCounts.get(key) || 0) + 1);
  }
  const weekdays = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"]
    .map((day) => `<span class="calendar-weekday">${day}</span>`).join("");
  const days = Array.from({ length: cellCount }, (_, index) => {
    const date = addDays(gridStart, index);
    const key = localDateKey(date);
    const count = eventCounts.get(key) || 0;
    const inRange = date >= selectedRange.start && date < selectedRange.end;
    const classes = [
      "calendar-day",
      date.getMonth() !== selected.getMonth() ? "outside" : "",
      key === todayKey ? "today" : "",
      key === selectedKey ? "selected" : "",
      state.calendarView !== "month" && inRange ? "in-range" : "",
      count ? "has-event" : "",
    ].filter(Boolean).join(" ");
    const eventLabel = count ? `, ${count} événement${count === 1 ? "" : "s"}` : "";
    return `<button class="${classes}" data-calendar-day="${key}" aria-label="${escapeHtml(formatEventDate(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}${eventLabel}" aria-pressed="${key === selectedKey}"><span>${date.getDate()}</span>${count ? `<small>${count}</small>` : ""}</button>`;
  }).join("");
  return `<div class="calendar-grid" aria-label="Calendrier de ${escapeHtml(formatEventDate(monthStart, { month: "long", year: "numeric" }))}">${weekdays}${days}</div>`;
}

function renderAgenda() {
  const { start, end } = calendarRange();
  const visible = state.events.filter((event) => {
    const eventStart = new Date(event.startsAt);
    const matchesPeriod = eventStart >= start && eventStart < end;
    const matchesRegistration = state.eventFilter !== "mine" || (event.registration && event.registration.status !== "cancelled");
    return matchesPeriod && matchesRegistration;
  });
  const grouped = new Map();
  for (const event of visible) {
    const key = localDateKey(event.startsAt);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(event);
  }
  const monthLabel = formatEventDate(state.calendarDate, { month: "long", year: "numeric" });
  return `<section class="page agenda-page">
    <div class="page-title"><div><p class="eyebrow">Cultiver ensemble</p><h1>Agenda</h1><p class="lede">Chantiers, ateliers et moments partagés au potager.</p></div>${isCoordinator() ? '<button class="round-add" id="create-event" aria-label="Créer un événement">+</button>' : ""}</div>
    <div class="calendar-card">
      <div class="calendar-toolbar"><button class="calendar-nav" data-calendar-nav="previous" aria-label="Mois précédent">‹</button><strong>${escapeHtml(monthLabel)}</strong><button class="calendar-nav" data-calendar-nav="next" aria-label="Mois suivant">›</button></div>
      <button class="calendar-today" id="calendar-today">Aujourd’hui</button>
      ${renderMonthCalendar()}
    </div>
    <div class="calendar-view-switch" aria-label="Période affichée">${[["day", "Jour"], ["week", "Semaine"], ["month", "Mois"]].map(([value, label]) => `<button data-calendar-view="${value}" class="${state.calendarView === value ? "active" : ""}" aria-pressed="${state.calendarView === value}">${label}</button>`).join("")}</div>
    <div class="agenda-selection"><div><p class="eyebrow">Événements affichés</p><h2>${escapeHtml(calendarRangeLabel())}</h2></div><span>${visible.length}</span></div>
    <div class="filter-row event-filters">${[["all", "Tous les événements"], ["mine", "Mes inscriptions"]].map(([value, label]) => `<button data-event-filter="${value}" class="${state.eventFilter === value ? "active" : ""}">${label}</button>`).join("")}</div>
    <div class="agenda-list" aria-live="polite">${grouped.size ? [...grouped.values()].map((events) => `<section class="event-day-group"><div class="event-day-heading"><strong>${escapeHtml(formatEventDate(events[0].startsAt, { weekday: "long", day: "numeric" }))}</strong><span>${escapeHtml(formatEventDate(events[0].startsAt, { month: "long" }))}</span></div>${events.map(eventCard).join("")}</section>`).join("") : '<div class="empty-state"><strong>Aucun rendez-vous pour cette période</strong><p>Choisissez un autre jour, une autre semaine ou un autre mois.</p></div>'}</div>
  </section>`;
}

function eventCard(event) {
  const meta = eventTypeMetaFor(event.type);
  const coverUrl = eventCoverUrl(event);
  const registration = event.registration;
  const capacity = event.capacity === null
    ? t(`${event.attendeeCount} inscrit${event.attendeeCount === 1 ? "" : "s"}`, `${event.attendeeCount} registration${event.attendeeCount === 1 ? "" : "s"}`, `${event.attendeeCount} inschrijving${event.attendeeCount === 1 ? "" : "en"}`)
    : t(`${event.attendeeCount}/${event.capacity} participants`, `${event.attendeeCount}/${event.capacity} participants`, `${event.attendeeCount}/${event.capacity} deelnemers`);
  const attendees = event.attendeeNames?.length ? `${event.attendeeNames.join(", ")}${event.attendeeOverflow ? ` +${event.attendeeOverflow}` : ""}` : t("Aucun inscrit", "No registrations");
  return `<button class="agenda-event-card type-${event.type} ${event.state === "cancelled" ? "cancelled" : ""}" data-event-id="${event.id}">
    ${coverUrl ? `<span class="event-card-thumb"><img src="${coverUrl}" alt="" loading="lazy"></span>` : `<span class="event-icon">${meta.icon}</span>`}<span class="event-card-copy"><small>${escapeHtml(formatTime(event.startsAt))}–${escapeHtml(formatTime(event.endsAt))} · ${escapeHtml(meta.label)}</small><strong>${escapeHtml(event.title)}</strong><span>⌖ ${escapeHtml(event.location)} · ${escapeHtml(capacity)}</span><em class="attendee-preview">${escapeHtml(attendees)}</em></span>
    <span class="event-card-tail">${event.state !== "published" ? `<em class="state-pill ${event.state}">${escapeHtml(eventStateLabel(event.state))}</em>` : registration && registration.status !== "cancelled" ? `<em class="registration-dot ${registration.status}">${registration.status === "waitlisted" ? t("Attente", "Waitlist") : t("Inscrit", "Going")}</em>` : "›"}</span>
  </button>`;
}

function miniBed(bed) {
  return `<button class="mini-bed" data-bed-id="${bed.id}">${thumbnail(bed)}<span><small>${escapeHtml(bed.code)}</small><strong>${escapeHtml(bed.crop || t("Planche disponible", "Available bed"))}</strong></span><b>›</b></button>`;
}

function thumbnail(bed, large = false) {
  if (bed.photoUrl) return `<span class="bed-thumb ${large ? "large" : ""}"><img src="${escapeHtml(bed.photoUrl)}" alt="Photo de la planche ${escapeHtml(bed.number)}" loading="lazy"></span>`;
  return `<span class="bed-thumb placeholder ${large ? "large" : ""}"><b>${escapeHtml(String(bed.number).padStart(2, "0"))}</b><small>${t("Photo à ajouter", "Add photo")}</small></span>`;
}

function harvestCard(harvest) {
  const unit = { piece: t("pièce", "piece", "stuk"), bunch: t("botte", "bunch", "bos") }[harvest.unit] ?? harvest.unit;
  const quantity = harvest.amount == null ? harvest.quantity : `${harvest.amount} ${unit}`;
  return `<article class="harvest-card">
    ${harvest.photoUrl ? `<img src="${escapeHtml(harvest.photoUrl)}" alt="${escapeHtml(t("Photo de récolte", "Harvest photo"))}" loading="lazy">` : ""}
    <div><strong>${escapeHtml(quantity || t("Récolte partagée", "Shared harvest"))}</strong>
      ${harvest.batchId ? `<p><a href="#/batches/${escapeHtml(harvest.batchId)}">${t("Voir le lot", "View batch", "Partij bekijken")}</a></p>` : ""}
      ${harvest.note ? `<p>${escapeHtml(harvest.note)}</p>` : ""}
      <small>${escapeHtml(harvest.memberName || t("Membre", "Member"))} - ${escapeHtml(harvest.harvestedOn || relativeDate(harvest.createdAt))}</small>
    </div>
  </article>`;
}

function bedNoteCard(note) {
  const label = note.type === "harvest" ? t("Récolte", "Harvest") : t("Potager", "Garden");
  const memberName = note.memberName === "Ancienne note" ? t("Ancienne note", "Legacy note") : note.memberName || t("Membre", "Member");
  return `<article class="note-card">
    <small>${escapeHtml(label)} - ${escapeHtml(memberName)} - ${escapeHtml(formatDateTime(note.createdAt))}</small>
    <p>${escapeHtml(note.body)}</p>
  </article>`;
}

function youtubeEmbedSrc(video) {
  const separator = video.embedUrl.includes("?") ? "&" : "?";
  return `${video.embedUrl}${separator}rel=0&origin=${encodeURIComponent(location.origin)}`;
}

function howToVideoCard(video) {
  return `<article class="how-to-card">
    <div class="video-frame"><iframe src="${escapeHtml(youtubeEmbedSrc(video))}" title="${escapeHtml(video.title)}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>
    <div><strong>${escapeHtml(video.title)}</strong>${video.note ? `<p>${escapeHtml(video.note)}</p>` : ""}</div>
  </article>`;
}

function filteredBeds() {
  const query = state.search.trim().toLocaleLowerCase("fr");
  return state.beds.filter((bed) => {
    const areaMatch = state.selectedAreaId === null || bed.areaId === state.selectedAreaId;
    const filterMatch = state.filter === "all" || (state.filter === "no-photo" ? !bed.photoUrl : bed.status === state.filter);
    const haystack = [bed.code, bed.number, bed.crop, bed.variety].join(" ").toLocaleLowerCase("fr");
    return areaMatch && filterMatch && (!query || haystack.includes(query));
  });
}

function renderGarden() {
  const beds = filteredBeds();
  const area = state.areas.find((item) => item.id === state.selectedAreaId) || state.areas[0];
  const bedCountLabel = (count) => t(`${count} planche${count === 1 ? "" : "s"}`, `${count} bed${count === 1 ? "" : "s"}`, `${count} bed${count === 1 ? "" : "den"}`);
  return `<section class="page garden-page">
    <div><a class="button secondary" href="#/garden-plan${area ? "/" + area.id : ""}">${t("Plan du jardin", "Garden plan", "Tuinplan")}</a></div>
    <div class="page-title"><div><p class="eyebrow">${t("Cultiver ensemble", "Growing together", "Samen tuinieren")}</p><h1>Les potagers</h1><p class="lede">${t("Les cultures et les travaux de chaque planche.", "Crops and work for every bed.", "Gewassen en werk voor elk bed.")}</p></div>${isCoordinator() ? '<button class="round-add" id="manage-areas" aria-label="Gérer les lieux">⚙</button>' : ""}</div>
    <div class="area-switcher">${state.areas.map((item) => `<button data-area-id="${item.id}" class="${item.id === area?.id ? "active" : ""}"><span><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(bedCountLabel(item.bedCount))}</small></span>${!item.membersCanAccess ? `<em>${t("Coordination", "Coordination")}</em>` : ""}</button>`).join("")}</div>
    ${area ? `<div class="area-intro"><div><p class="eyebrow">${area.membersCanAccess ? t("Accessible aux membres", "Accessible to members") : t("Accès coordinateurs", "Coordinator access")}</p><h2>${escapeHtml(area.name)}</h2><p>${escapeHtml(area.description || t("Lieu du potager partagé.", "Shared garden place."))}</p></div>${isCoordinator() ? `<button class="button secondary" id="add-bed">+ ${t("Ajouter une planche", "Add a bed")}</button>` : ""}</div>` : ""}
    <label class="search-box"><span>⌕</span><input id="bed-search" type="search" value="${escapeHtml(state.search)}" placeholder="${t("Numéro, culture ou variété…", "Number, crop or variety...", "Nummer, gewas of variëteit...")}" aria-label="${t("Rechercher une planche", "Search for a bed")}"></label>
    <div class="filter-row">
      ${[["all", t("Toutes", "All")], ["harvest", t("À récolter", "To harvest")], ["growing", t("Ça pousse", "Growing")], ["ready", t("Disponibles", "Available")], ["clear", t("À nettoyer", "To clear")], ["no-photo", t("Sans photo", "No photo")]].map(([value, label]) => `<button data-filter="${value}" class="${state.filter === value ? "active" : ""}">${label}</button>`).join("")}
    </div>
    ${beds.length ? `<section class="bed-group"><div class="bed-card-list">${beds.map(bedCard).join("")}</div></section>` : `<div class="empty-state"><strong>${t("Aucune planche trouvée", "No beds found")}</strong><p>${isCoordinator() ? t("Ajoutez une première planche ou changez de filtre.", "Add a first bed or change the filter.") : t("Essayez un autre filtre ou terme de recherche.", "Try another filter or search term.")}</p></div>`}
  </section>`;
}

function bedCard(bed) {
  const status = statusMetaFor(bed.status);
  return `<button class="bed-card" data-bed-id="${bed.id}">
    ${thumbnail(bed)}
    <span class="bed-card-body"><span class="bed-card-location"><b>${escapeHtml(bed.code)}</b></span><strong>${escapeHtml(bed.crop || t("Planche disponible", "Available bed"))}</strong><small>${escapeHtml(bed.variety || t("Culture à préciser", "Crop to specify"))}</small><span class="bed-updated">${t("Mis à jour", "Updated")} ${escapeHtml(relativeDate(bed.updatedAt).toLowerCase())}</span></span>
    <span class="status-badge ${status.tone}">${escapeHtml(status.label)}</span>
  </button>`;
}

function brandingSettings() {
  const items = [
    ["login", t("Accueil et connexion", "Welcome and sign-in"), t("Visible avant la connexion et sur les invitations.", "Shown before sign-in and on invitations.")],
    ["today", t("Page Aujourd’hui", "Today page"), t("Image principale du tableau de bord.", "Main dashboard image.")],
    ["event", t("Événements privés", "Private events"), t("Image utilisée dans l’agenda des membres uniquement.", "Used only in the member event calendar.")],
    ["public", t("Page publique", "Public page"), t("Photo publiée uniquement lorsque vous la choisissez ici.", "Published only when you explicitly choose it here.")],
  ];
  return `<section class="panel branding-panel"><div class="section-heading compact"><div><p class="eyebrow">${t("Identité du jardin", "Garden identity")}</p><h2>${t("Images de l’application", "App images")}</h2></div></div><div class="branding-list">${items.map(([kind, title, description]) => `<div class="branding-setting" data-branding-kind="${kind}"><div class="branding-preview ${kind} ${state.branding[kind] ? "has-image" : ""}">${state.branding[kind] ? `<img src="${escapeHtml(state.branding[kind])}" alt="">` : `<span>${t("Image neutre", "Neutral image")}</span>`}</div><div class="branding-setting-copy"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(description)}</small><div class="branding-actions"><label class="button secondary file-button">${cameraIcon()}<span>${state.branding[kind] ? t("Remplacer", "Replace") : t("Choisir une photo", "Choose photo")}</span><input data-branding-input="${kind}" type="file" accept="image/jpeg,image/png,image/webp"></label>${state.branding[kind] ? `<button class="button ghost" type="button" data-branding-reset="${kind}">${t("Utiliser l’image neutre", "Use neutral image")}</button>` : ""}</div></div></div>`).join("")}</div></section>`;
}

function publicSiteAdminSettings() {
  const locale = currentLocale();
  const title = state.publicSite.titles?.[locale] || "";
  const philosophy = state.publicSite.philosophies?.[locale] || "";
  return `<section class="panel public-site-admin-panel">
    <div class="section-heading compact"><div><p class="eyebrow">${t("Publication", "Publishing", "Publicatie")}</p><h2>${t("Page publique", "Public page", "Publieke pagina")}</h2></div>${state.publicSite.enabled ? `<a class="button ghost" href="/public">${t("Voir la page", "View page", "Pagina bekijken")}</a>` : ""}</div>
    <p class="muted">${t("La page, ses textes, ses événements et sa photo restent invisibles jusqu’à une publication explicite.", "The page, its text, events, and photo remain hidden until you publish them explicitly.", "De pagina, teksten, evenementen en foto blijven verborgen totdat u ze uitdrukkelijk publiceert.")}</p>
    <form id="public-site-settings-form" class="form-stack compact-form">
      <label class="access-toggle"><input name="enabled" type="checkbox" ${state.publicSite.enabled ? "checked" : ""}><span><strong>${t("Publier la page publique", "Publish the public page", "Publieke pagina publiceren")}</strong><small>${t("Seuls les événements marqués Public et Publié apparaîtront.", "Only events marked Public and Published will appear.", "Alleen evenementen gemarkeerd als Openbaar en Gepubliceerd verschijnen.")}</small></span></label>
      <div class="public-language-note"><strong>${localeLabels[locale]}</strong><span>${t("Vous modifiez le texte de la langue active. Changez la langue de l’application pour compléter les autres versions.", "You are editing the active language. Switch the app language to complete other versions.", "U bewerkt de actieve taal. Wissel van taal om de andere versies aan te vullen.")}</span></div>
      <label>${t("Titre public", "Public title", "Publieke titel")}<input name="title" maxlength="180" value="${escapeHtml(title)}" placeholder="${t("Ex. Un parc vivant, cultivé ensemble", "E.g. A living park, grown together", "Bijv. Een levend park, samen geteeld")}"></label>
      <label>${t("Philosophie du parc et du potager", "Park and garden philosophy", "Filosofie van park en moestuin")}<textarea name="philosophy" maxlength="5000" rows="8" placeholder="${t("Expliquez ce qui guide le projet, comment participer et ce que vous cultivez ensemble.", "Explain what guides the project, how people can join, and what you grow together.", "Leg uit wat het project drijft, hoe mensen kunnen deelnemen en wat jullie samen telen.")}">${escapeHtml(philosophy)}</textarea></label>
      <button class="button primary" type="submit">${t("Enregistrer la page publique", "Save public page", "Publieke pagina opslaan")}</button>
    </form>
  </section>`;
}

function renderProfile() {
  const registrations = state.events.filter((event) => event.registration && event.registration.status !== "cancelled" && new Date(event.endsAt) >= new Date());
  return `<section class="page profile-page">
    <div class="profile-hero"><div class="profile-photo-control"><span class="profile-avatar">${avatarContent(state.member)}</span><label class="profile-photo-button file-button camera-upload-button" aria-label="Ajouter ou changer ma photo" title="Ajouter ou changer ma photo">${cameraIcon()}<input id="profile-photo-input" type="file" accept="image/jpeg,image/png,image/webp"></label></div><h1>${escapeHtml(state.member.displayName)}</h1><p>${escapeHtml(roleLabel(state.member.role))} · @${escapeHtml(state.member.username)}</p><small>Appuyez sur l'appareil photo pour ajouter ou changer votre photo.</small></div>
    <section class="panel"><div class="section-heading compact"><div><p class="eyebrow">À venir</p><h2>Mes inscriptions</h2></div><span class="count-pill">${registrations.length}</span></div>${registrations.length ? `<div class="profile-event-list">${registrations.map(compactEventCard).join("")}</div>` : '<p class="muted">Vous n’êtes inscrit à aucun événement à venir.</p>'}</section>
    <section class="panel"><div class="section-heading compact"><div><p class="eyebrow">Mon compte</p><h2>Mon profil</h2></div></div>
      <form id="profile-form" class="form-stack compact-form">
        <label>Nom affiché<input name="displayName" value="${escapeHtml(state.member.displayName)}" required></label>
        <label>À propos<textarea name="bio" maxlength="400" placeholder="Votre rôle ou ce que vous aimez faire au potager…">${escapeHtml(state.member.bio)}</textarea></label>
        <label>Langue<select name="preferredLocale"><option value="fr" ${state.member.preferredLocale === "fr" ? "selected" : ""}>Français</option><option value="nl" ${state.member.preferredLocale === "nl" ? "selected" : ""}>Nederlands</option><option value="en" ${state.member.preferredLocale === "en" ? "selected" : ""}>English</option></select></label>
        <label>Mot de passe actuel <small>(requis pour le modifier)</small><input name="currentPassword" type="password" autocomplete="current-password"></label>
        <label>Nouveau mot de passe <small>(facultatif)</small><input name="newPassword" type="password" autocomplete="new-password" minlength="12"></label>
        <button class="button primary" type="submit">Enregistrer mon profil</button>
      </form>
    </section>
    ${applicationSettingsPanel()}
    <button class="button ghost logout-button" id="logout-button">Se déconnecter</button>
  </section>`;
}

function formatUptime(seconds) {
  if (!Number.isInteger(seconds) || seconds < 0) return null;
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (days > 0) return `${days}${t("j", "d", "d")} ${hours}${t("h", "h", "u")}`;
  if (hours > 0) return `${hours}${t("h", "h", "u")} ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${secs}s`;
  return `${secs}s`;
}

function renderSystemInfoPanel() {
  const info = state.systemInfo;
  const unknown = t("Inconnue", "Unknown", "Onbekend");
  let body = `<p class="muted">${t("Chargement de la version du serveur…", "Loading server version…", "Serverversie laden…")}</p>`;
  let badge = "";
  if (info.status === "ready" || info.status === "unknown") {
    badge = info.version
      ? `<span class="count-pill" id="server-version-value">v${escapeHtml(info.version)}</span>`
      : `<span class="count-pill" id="server-version-value">${unknown}</span>`;
    const commitText = info.commit ? info.commit.slice(0, 12) : unknown;
    const builtAtText = info.builtAt ? formatDate(info.builtAt) : unknown;
    const frontendText = loadedFrontendBuild ?? unknown;
    const schemaText = Number.isInteger(info.schemaVersion) ? `v${info.schemaVersion}` : unknown;
    const uptimeText = formatUptime(info.uptimeSeconds) ?? unknown;
    const isStaleClient = Boolean(loadedFrontendBuild && info.buildId && loadedFrontendBuild !== info.buildId);
    const staleNotice = isStaleClient
      ? `<p class="form-error" id="stale-client-warning" role="alert">${escapeHtml(t("Les fichiers chargés dans ce navigateur ne correspondent pas à la version active du serveur. Rechargez la page pour actualiser l’interface.", "Client assets loaded in this browser do not match the running server build. Reload to update the interface.", "De geladen browserbestanden komen niet overeen met de actieve serverversie. Herlaad de pagina om bij te werken."))}</p><button class="button secondary" type="button" id="system-info-reload">${t("Recharger l’interface", "Reload interface", "Interface herladen")}</button>`
      : loadedFrontendBuild && info.buildId
        ? `<p class="muted" id="client-sync-status">${t("Interface et serveur synchronisés.", "Frontend and server builds match.", "Interface en server komen overeen.")}</p>`
        : "";
    body = `<dl class="meta-list system-info-list">
      <div><dt>${t("Build serveur", "Backend build", "Serverbuild")}</dt><dd id="server-build-id">${escapeHtml(info.buildId ?? unknown)}</dd></div>
      <div><dt>${t("Commit", "Commit", "Commit")}</dt><dd id="server-build-commit">${escapeHtml(commitText)}</dd></div>
      <div><dt>${t("Construit le", "Built at", "Gebouwd op")}</dt><dd id="server-build-time">${escapeHtml(builtAtText)}</dd></div>
      <div><dt>${t("Interface chargée", "Loaded frontend", "Geladen interface")}</dt><dd id="frontend-build-id">${escapeHtml(frontendText)}</dd></div>
      <div><dt>${t("Schéma SQLite", "Schema migration", "Databankmigratie")}</dt><dd id="server-schema-version">${escapeHtml(schemaText)}</dd></div>
      <div><dt>${t("Disponibilité", "Uptime", "Looptijd")}</dt><dd id="server-uptime">${escapeHtml(uptimeText)}</dd></div>
    </dl>${staleNotice}`;
  } else if (info.status === "error") {
    body = `<p class="form-error" role="alert">${escapeHtml(t("Impossible de charger la version du serveur.", "Unable to load server version.", "Kan de serverversie niet laden."))}${info.error ? ` (${escapeHtml(info.error)})` : ""}</p><button class="button secondary" type="button" id="system-info-retry">${t("Réessayer", "Retry", "Opnieuw proberen")}</button>`;
  }
  return `<section class="panel system-info-panel" aria-live="polite"><div class="section-heading compact"><div><p class="eyebrow">${t("Système", "System", "Systeem")}</p><h2>${t("Version et build du serveur", "Server version and build", "Serverversie en build")}</h2></div>${badge}</div>${body}</section>`;
}

function renderMemberAccessPanels() {
  const isAdmin = state.member.role === "admin";
  return `<section class="panel coordinator-panel"><div class="section-heading compact"><div><p class="eyebrow">${t("Accès", "Access", "Toegang")}</p><h2>${t("Inviter un membre", "Invite a member", "Een lid uitnodigen")}</h2></div></div><p class="muted">${t("Créez un lien valable 7 jours et partagez-le par votre canal habituel.", "Create a link valid for 7 days and share it through your usual channel.", "Maak een link die 7 dagen geldig is en deel deze via uw gebruikelijke kanaal.")}</p><form id="invite-create-form" class="inline-form"><select name="role"><option value="member">${t("Membre", "Member", "Lid")}</option>${isAdmin ? `<option value="coordinator">${t("Coordinateur", "Coordinator", "Coördinator")}</option>` : ""}</select><button class="button secondary" type="submit">${t("Créer une invitation", "Create invitation", "Uitnodiging maken")}</button></form><div id="invite-result"></div></section>
    <section class="panel member-panel"><div class="section-heading compact"><div><p class="eyebrow">${t("Profils", "Profiles", "Profielen")}</p><h2>${t("Les membres", "Members", "Leden")}</h2></div><span class="count-pill">${state.members.length}</span></div><div class="member-list">${state.members.map((member) => `<div class="member-row"><span class="avatar-button">${avatarContent(member)}</span><span><strong>${escapeHtml(member.displayName)}</strong><small>${escapeHtml(roleLabel(member.role))} · @${escapeHtml(member.username)}</small></span><div class="member-admin-actions">${isAdmin && member.role !== "admin" ? `<form class="member-role-form" data-member-role-form="${member.id}"><label class="sr-only" for="member-role-${member.id}">${t("Type de membre", "Member type", "Ledentype")}</label><select id="member-role-${member.id}" name="role"><option value="member" ${member.role === "member" ? "selected" : ""}>${t("Membre", "Member", "Lid")}</option><option value="coordinator" ${member.role === "coordinator" ? "selected" : ""}>${t("Coordinateur", "Coordinator", "Coördinator")}</option></select><button class="reset-link-button" type="submit">${t("Enregistrer", "Save", "Opslaan")}</button></form>` : ""}${member.id !== state.member.id && (member.role === "member" || isAdmin) ? `<button class="reset-link-button" data-reset-member="${member.id}">${t("Nouvel accès", "New access", "Nieuwe toegang")}</button>` : ""}</div></div>`).join("")}</div><div id="reset-result"></div></section>`;
}

function renderParkAreasConfigPanel() {
  const areaRows = state.areas.length
    ? `<div class="member-list">${state.areas.map((area) => `<div class="member-row"><span class="area-code">${escapeHtml(area.codePrefix)}</span><span><strong>${escapeHtml(area.name)}</strong><small>${area.bedCount} ${t(area.bedCount === 1 ? "planche" : "planches", area.bedCount === 1 ? "bed" : "beds", area.bedCount === 1 ? "bed" : "bedden")} · ${area.membersCanAccess ? t("Accessible aux membres", "Accessible to members", "Toegankelijk voor leden") : t("Coordinateurs uniquement", "Coordinators only", "Alleen coördinatoren")}</small></span></div>`).join("")}</div>`
    : `<p class="muted">${t("Aucun lieu configuré pour le moment.", "No areas configured yet.", "Nog geen gebieden ingesteld.")}</p>`;
  return `<section class="panel areas-config-panel"><div class="section-heading compact"><div><p class="eyebrow">${t("Parc et zones", "Park and areas", "Park en zones")}</p><h2>${t("Lieux et accès des zones", "Areas and zone access", "Gebieden en toegang")}</h2></div><span class="count-pill">${state.areas.length}</span></div><p class="muted">${t("Nom du parc :", "Park name:", "Naam van het park:")} <strong>${escapeHtml(state.parcName)}</strong>. ${t("Modifiez les lieux, préfixes et autorisations d’accès.", "Edit garden areas, code prefixes, and member access.", "Beheer gebieden, voorvoegsels en toegang voor leden.")}</p>${areaRows}<button class="button secondary" type="button" id="manage-areas">${t("Gérer les lieux", "Manage areas", "Gebieden beheren")}</button></section>`;
}

function renderDiagnosticsPanel() {
  const info = state.systemInfo;
  const unknown = t("Inconnu", "Unknown", "Onbekend");
  const swActive = "serviceWorker" in navigator
    ? (navigator.serviceWorker.controller ? t("Actif", "Active", "Actief") : t("Non contrôlé", "Not controlling", "Niet actief"))
    : t("Non pris en charge", "Unsupported", "Niet ondersteund");
  const pushPermission = "Notification" in window ? Notification.permission : unknown;
  const syncText = loadedFrontendBuild && info.buildId
    ? (loadedFrontendBuild === info.buildId
      ? t("Synchronisé", "Matched", "Gesynchroniseerd")
      : t("Obsolète (rechargement recommandé)", "Stale (reload recommended)", "Verouderd (herladen aanbevolen)"))
    : unknown;
  return `<section class="panel diagnostics-panel"><div class="section-heading compact"><div><p class="eyebrow">${t("Diagnostics", "Diagnostics", "Diagnostiek")}</p><h2>${t("État client et serveur", "Client and server diagnostics", "Client- en serverdiagnostiek")}</h2></div></div>
    <dl class="meta-list system-info-list">
      <div><dt>${t("Synchronisation client", "Client asset match", "Clientsynchronisatie")}</dt><dd id="diag-client-sync">${escapeHtml(syncText)}</dd></div>
      <div><dt>${t("Service worker", "Service worker", "Serviceworker")}</dt><dd>${escapeHtml(swActive)}</dd></div>
      <div><dt>${t("Notifications navigateur", "Browser notifications", "Browsermeldingen")}</dt><dd>${escapeHtml(pushPermission)}</dd></div>
      <div><dt>${t("Schéma SQLite", "SQLite schema", "SQLite-schema")}</dt><dd>${Number.isInteger(info.schemaVersion) ? `v${info.schemaVersion}` : escapeHtml(unknown)}</dd></div>
    </dl>
    <div class="button-row"><button class="button secondary" type="button" id="system-info-retry">${t("Actualiser les informations", "Refresh diagnostics", "Diagnostiek vernieuwen")}</button><button class="button ghost" type="button" id="system-info-reload">${t("Recharger l’interface", "Reload interface", "Interface herladen")}</button></div>
  </section>`;
}

function renderManagement() {
  if (!isCoordinator()) return renderProfile();
  if (state.member.role !== "admin") {
    return `<section class="page profile-page">
      <p class="eyebrow">${t("Coordination", "Coordination", "Coördinatie")}</p>
      <h1>${t("Comptes membres", "Member accounts", "Ledenaccounts")}</h1>
      ${renderMemberAccessPanels()}
      ${renderParkAreasConfigPanel()}
    </section>`;
  }
  const sections = [
    ["system", t("Système", "System", "Systeem")],
    ["members", t("Membres et accès", "Members & access", "Leden en toegang")],
    ["configuration", t("Configuration", "Configuration", "Configuratie")],
    ["data", t("Données et sauvegarde", "Data & backup", "Gegevens en back-up")],
    ["diagnostics", t("Diagnostics", "Diagnostics", "Diagnostiek")],
  ];
  const active = sections.some(([id]) => id === state.adminSection) ? state.adminSection : "system";
  let content = "";
  if (active === "system") {
    content = `${renderSystemInfoPanel()}
      <section class="panel"><div class="section-heading compact"><div><p class="eyebrow">${t("Aperçu", "Overview", "Overzicht")}</p><h2>${escapeHtml(state.parcName)}</h2></div></div>
        <dl class="meta-list system-info-list">
          <div><dt>${t("Membres", "Members", "Leden")}</dt><dd>${state.members.length}</dd></div>
          <div><dt>${t("Lieux", "Areas", "Gebieden")}</dt><dd>${state.areas.length}</dd></div>
          <div><dt>${t("Page publique", "Public page", "Publieke pagina")}</dt><dd>${state.publicSite.enabled ? t("Publiée", "Published", "Gepubliceerd") : t("Privée", "Private", "Privé")}</dd></div>
        </dl>
      </section>`;
  } else if (active === "members") {
    content = renderMemberAccessPanels();
  } else if (active === "configuration") {
    content = `${renderParkAreasConfigPanel()}${publicSiteAdminSettings()}${brandingSettings()}`;
  } else if (active === "data") {
    content = `<section class="panel backup-panel"><div class="section-heading compact"><div><p class="eyebrow">${t("Données", "Data", "Gegevens")}</p><h2>${t("Sauvegarde complète", "Complete backup", "Volledige back-up")}</h2></div></div><p class="muted">${t("Cette exportation contient toutes les données privées de ParcOS, les mots de passe hachés et les médias téléversés. Conservez-la dans un emplacement sûr.", "This export contains all private ParcOS data, password hashes, and uploaded media. Store it securely.", "Deze export bevat alle privégegevens van ParcOS, wachtwoord-hashes en geüploade media. Bewaar hem veilig.")}</p><form id="complete-backup-form" class="form-stack compact-form"><label>${t("Mot de passe actuel", "Current password", "Huidig wachtwoord")}<input name="currentPassword" type="password" autocomplete="current-password" required></label><button class="button secondary" type="submit">${t("Télécharger la sauvegarde complète", "Download complete backup", "Volledige back-up downloaden")}</button></form><div id="backup-result"></div></section>
      <section class="panel translation-panel"><div class="section-heading compact"><div><p class="eyebrow">${t("Langues", "Languages", "Talen")}</p><h2>${t("Traductions du contenu", "Content translations", "Inhoudsvertalingen")}</h2></div></div><p class="muted">${t("Téléchargez un fichier horodaté avec uniquement les textes manquants ou devenus obsolètes, complétez le champ translation puis réimportez le même fichier.", "Download a timestamped file with only missing or stale text, fill the translation field, then reimport the same file.", "Download een bestand met tijdstempel met enkel ontbrekende of verouderde teksten, vul het veld translation in en importeer hetzelfde bestand opnieuw.")}</p><div class="translation-actions"><button class="button secondary" type="button" id="translation-export">${t("Télécharger le fichier horodaté", "Download timestamped file", "Bestand met tijdstempel downloaden")}</button><form id="translation-import-form" class="form-stack compact-form"><label>${t("Fichier JSON traduit", "Translated JSON file", "Vertaald JSON-bestand")}<input id="translation-file" type="file" accept=".json,application/json" required></label><button class="button secondary" type="submit">${t("Réimporter les traductions", "Import translations", "Vertalingen importeren")}</button></form></div><div id="translation-result"></div></section>
      <section class="panel import-panel"><div class="section-heading compact"><div><p class="eyebrow">${t("Import", "Import", "Import")}</p><h2>${t("Importer des données", "Import data", "Gegevens importeren")}</h2></div></div><p class="muted">${t("Import CSV exporté depuis Excel. Les lignes acceptées utilisent la colonne entity : area, bed, event ou member.", "CSV import exported from Excel. Accepted rows use the entity column: area, bed, event, or member.", "CSV-import vanuit Excel. Aanvaarde rijen gebruiken de kolom entity: area, bed, event of member.")}</p><form id="import-form" class="form-stack compact-form"><label>${t("Fichier CSV", "CSV file", "CSV-bestand")}<input id="import-file" type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" required></label><button class="button secondary" type="submit">${t("Importer le fichier", "Import file", "Bestand importeren")}</button></form><div id="import-result"></div></section>`;
  } else {
    content = renderDiagnosticsPanel();
  }
  return `<section class="page profile-page admin-page">
    <header class="ui-page-head"><div><p class="eyebrow">${t("Administration", "Administration", "Beheer")}</p><h1>${t("Administration", "Administration", "Beheer")}</h1></div></header>
    <nav class="filter-row admin-section-nav" aria-label="${t("Sections d’administration", "Administration sections", "Beheersecties")}">
      ${sections.map(([id, label]) => `<button type="button" data-admin-section="${id}" class="${active === id ? "active" : ""}" aria-current="${active === id ? "page" : "false"}">${escapeHtml(label)}</button>`).join("")}
    </nav>
    ${content}
  </section>`;
}

function applicationSettingsPanel() {
  const preferences = state.notificationPreferences;
  const pushSupported = window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const installAction = state.installed
    ? `<span class="installed-pill">✓ ${t("Application installée", "App installed", "App geïnstalleerd")}</span>`
    : state.installPrompt
      ? `<button class="button primary" id="install-app" type="button">${t("Installer ParcOS", "Install ParcOS", "ParcOS installeren")}</button>`
      : `<p class="muted install-guidance">${t("Dans le menu du navigateur, choisissez « Ajouter à l’écran d’accueil » ou « Installer l’application ».", "In your browser menu, choose Add to Home Screen or Install app.", "Kies in het browsermenu Toevoegen aan startscherm of App installeren.")}</p>`;
  const status = preferences.enabled
    ? `<span class="notification-status enabled">✓ ${t("Notifications activées", "Notifications enabled", "Meldingen ingeschakeld")}</span>`
    : `<span class="notification-status">${t("Notifications désactivées", "Notifications disabled", "Meldingen uitgeschakeld")}</span>`;
  const permissionNote = pushSupported
    ? Notification.permission === "denied"
      ? `<p class="form-error">${t("Les notifications sont bloquées dans les réglages de ce navigateur. Autorisez ParcOS avant de réessayer.", "Notifications are blocked in this browser's settings. Allow ParcOS before trying again.", "Meldingen zijn geblokkeerd in de browserinstellingen. Sta ParcOS toe en probeer opnieuw.")}</p>`
      : `<p class="privacy-note">${t("ParcOS demandera l’autorisation du téléphone uniquement après avoir appuyé sur Activer. L’écran verrouillé n’affiche aucun nom ni contenu privé.", "ParcOS asks for phone permission only after you press Enable. Lock-screen notifications contain no names or private content.", "ParcOS vraagt pas toestemming van uw telefoon nadat u op Inschakelen drukt. Op het vergrendelscherm verschijnen geen namen of privé-inhoud.")}</p>`
    : `<p class="muted install-guidance">${t("Pour recevoir des notifications, ouvrez ParcOS via HTTPS dans un navigateur compatible. Sur iPhone, installez d’abord l’application sur l’écran d’accueil.", "To receive notifications, open ParcOS over HTTPS in a supported browser. On iPhone, install the app on your Home Screen first.", "Open ParcOS via HTTPS in een ondersteunde browser om meldingen te ontvangen. Installeer de app op een iPhone eerst op het startscherm.")}</p>`;
  const notificationAction = preferences.enabled
    ? `<button class="button ghost" id="disable-notifications" type="button">${t("Désactiver", "Disable", "Uitschakelen")}</button>`
    : pushSupported && Notification.permission !== "denied"
      ? `<button class="button primary" id="enable-notifications" type="button">${t("Activer les notifications", "Enable notifications", "Meldingen inschakelen")}</button>`
      : "";
  return `<section class="panel application-panel">
    <div class="section-heading compact"><div><p class="eyebrow">${t("Sur ce téléphone", "On this phone", "Op deze telefoon")}</p><h2>${t("Application et notifications", "App and notifications", "App en meldingen")}</h2></div></div>
    <p class="muted">${t("Installez ParcOS pour l’ouvrir comme une application. Le badge Accueil indique les nouvelles publications et réponses.", "Install ParcOS to open it like an app. The Home badge shows new posts and replies.", "Installeer ParcOS om het als app te openen. De badge bij Start toont nieuwe berichten en antwoorden.")}</p>
    ${installAction}
    <div class="notification-settings-heading"><h3>${t("Résumé quotidien", "Daily summary", "Dagelijks overzicht")}</h3>${status}</div>
    <p class="muted">${t("Au maximum une notification par jour, uniquement s’il y a du nouveau. L’heure et les sujets peuvent être choisis avant l’activation.", "At most one notification a day, only when something is new. Choose the time and topics before enabling it.", "Maximaal één melding per dag, alleen als er nieuws is. Kies het tijdstip en de onderwerpen voordat u meldingen inschakelt.")}</p>
    <form id="notification-preferences-form" class="form-stack compact-form">
      <label>${t("Heure du résumé", "Summary time", "Tijdstip van overzicht")}<input name="deliveryTime" type="time" value="${escapeHtml(preferences.deliveryTime)}" required></label>
      <p class="notification-time-zone">${t("Fuseau horaire", "Time zone", "Tijdzone")}: <strong>${escapeHtml(preferences.timeZone)}</strong></p>
      <fieldset class="notification-categories"><legend>${t("Inclure", "Include", "Opnemen")}</legend>
        <label class="access-toggle"><input name="feedPosts" type="checkbox" ${preferences.categories.feedPosts ? "checked" : ""}><span><strong>${t("Publications et annonces", "Posts and announcements", "Berichten en aankondigingen")}</strong><small>${t("Nouvelles publications du jardin", "New garden posts", "Nieuwe tuinberichten")}</small></span></label>
        <label class="access-toggle"><input name="feedReplies" type="checkbox" ${preferences.categories.feedReplies ? "checked" : ""}><span><strong>${t("Réponses", "Replies", "Reacties")}</strong><small>${t("Nouvelles réponses aux discussions", "New discussion replies", "Nieuwe reacties op gesprekken")}</small></span></label>
      </fieldset>
      ${permissionNote}
      <div class="button-row notification-actions"><button class="button secondary" type="submit">${t("Enregistrer mes choix", "Save my choices", "Mijn keuzes opslaan")}</button>${notificationAction}</div>
    </form>
  </section>`;
}

function bindShell() {
  document.querySelector("#admin-entry")?.addEventListener("click", () => {
    if (state.member?.role !== "admin") return;
    state.mobileMoreOpen = false;
    saveWorkspaceChoice("administration");
    navigateToHash(`#/admin/${state.adminSection || "system"}`);
  });
  document.querySelectorAll("[data-workspace-pick]").forEach((button) => button.addEventListener("click", () => {
    const workspace = button.dataset.workspacePick;
    if (!availableWorkspaces(state.member?.role).includes(workspace)) return;
    state.mobileMoreOpen = false;
    saveWorkspaceChoice(workspace);
    navigateToHash(defaultHashForWorkspace(workspace, state.member.role));
  }));
  document.querySelectorAll("[data-route-hash]").forEach((button) => button.addEventListener("click", () => {
    state.mobileMoreOpen = false;
    navigateToHash(button.dataset.routeHash);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));
  document.querySelectorAll("[data-admin-section]").forEach((button) => button.addEventListener("click", () => {
    state.adminSection = button.dataset.adminSection;
    navigateToHash(`#/admin/${state.adminSection}`);
  }));
  document.querySelector("#mobile-more-toggle")?.addEventListener("click", () => {
    state.mobileMoreOpen = !state.mobileMoreOpen;
    renderApp();
  });
  document.querySelectorAll("[data-close-more]").forEach((el) => el.addEventListener("click", (event) => {
    if (event.target === el || el.tagName === "BUTTON") {
      state.mobileMoreOpen = false;
      renderApp();
    }
  }));
  document.querySelectorAll("[data-quick-log]").forEach((button) => button.addEventListener("click", () => {
    state.mobileMoreOpen = false;
    renderQuickLog();
  }));
  document.querySelector("#system-info-retry")?.addEventListener("click", () => {
    loadSystemInfo();
  });
  document.querySelector("#system-info-reload")?.addEventListener("click", () => {
    window.location.reload();
  });
  document.querySelector("#workspace-select")?.addEventListener("change", (event) => {
    const workspace = event.target.value;
    state.mobileMoreOpen = false;
    saveWorkspaceChoice(workspace);
    navigateToHash(defaultHashForWorkspace(workspace, state.member.role));
    document.querySelector("#workspace-select")?.focus();
  });
  document.querySelectorAll("[data-page]").forEach((button) => button.addEventListener("click", () => {
    navigateToHash(legacyPageToHash(button.dataset.page, state.member.role));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));
  document.querySelectorAll("[data-filter-link]").forEach((button) => button.addEventListener("click", () => {
    state.filter = button.dataset.filterLink;
    navigateToHash("#/garden");
  }));
  document.querySelectorAll("[data-filter]").forEach((button) => button.addEventListener("click", () => {
    state.filter = button.dataset.filter;
    renderApp();
  }));
  document.querySelectorAll("[data-area-id]").forEach((button) => button.addEventListener("click", () => {
    state.selectedAreaId = Number(button.dataset.areaId);
    state.filter = "all";
    state.search = "";
    renderApp();
  }));
  document.querySelector("#bed-search")?.addEventListener("input", (event) => {
    const caret = event.target.selectionStart;
    state.search = event.target.value;
    renderApp();
    const next = document.querySelector("#bed-search");
    next.focus();
    next.setSelectionRange(caret, caret);
  });
  document.querySelectorAll("[data-bed-id]").forEach((button) => button.addEventListener("click", () => openBed(Number(button.dataset.bedId))));
  document.querySelector("#quick-log")?.addEventListener("click", () => renderQuickLog());
  document.querySelector("#today-quick-log")?.addEventListener("click", () => renderQuickLog());
  document.querySelector("#feed-composer-form")?.addEventListener("submit", submitFeedPost);
  document.querySelector("#mark-feed-read")?.addEventListener("click", markFeedRead);
  document.querySelector("#install-app")?.addEventListener("click", installApp);
  document.querySelector("#notification-preferences-form")?.addEventListener("submit", saveNotificationPreferences);
  document.querySelector("#enable-notifications")?.addEventListener("click", enableNotifications);
  document.querySelector("#disable-notifications")?.addEventListener("click", disableNotifications);
  document.querySelectorAll("[data-feed-reply-form]").forEach((form) => form.addEventListener("submit", submitFeedReply));
  document.querySelectorAll("[data-delete-feed-post]").forEach((button) => button.addEventListener("click", () => deleteFeedPost(button)));
  document.querySelectorAll("[data-delete-feed-reply]").forEach((button) => button.addEventListener("click", () => deleteFeedReply(button)));
  document.querySelector("#create-task")?.addEventListener("click", renderCreateTaskForm);
  document.querySelectorAll("[data-task-page]").forEach((button) => button.addEventListener("click", () => {
    const kind = button.dataset.taskGroup;
    state.taskPages[kind] = Number(button.dataset.taskPage);
    renderApp();
    document.querySelector(`#task-group-${kind}-title`)?.focus();
  }));
  document.querySelectorAll("[data-task-action]").forEach((button) => button.addEventListener("click", () => updateTaskAction(button)));
  document.querySelector("#manage-areas")?.addEventListener("click", renderAreasManager);
  document.querySelector("#add-bed")?.addEventListener("click", renderCreateBedForm);
  document.querySelectorAll("[data-event-id]").forEach((button) => button.addEventListener("click", () => openEvent(Number(button.dataset.eventId))));
  document.querySelectorAll("[data-calendar-nav]").forEach((button) => button.addEventListener("click", () => {
    const next = new Date(state.calendarDate);
    next.setDate(1);
    next.setMonth(next.getMonth() + (button.dataset.calendarNav === "next" ? 1 : -1));
    state.calendarDate = next;
    renderApp();
  }));
  document.querySelectorAll("[data-calendar-day]").forEach((button) => button.addEventListener("click", () => {
    state.calendarDate = new Date(`${button.dataset.calendarDay}T12:00:00`);
    state.calendarView = "day";
    renderApp();
  }));
  document.querySelectorAll("[data-calendar-view]").forEach((button) => button.addEventListener("click", () => {
    state.calendarView = button.dataset.calendarView;
    renderApp();
  }));
  document.querySelector("#calendar-today")?.addEventListener("click", () => {
    state.calendarDate = new Date();
    state.calendarView = "day";
    renderApp();
  });
  document.querySelectorAll("[data-event-filter]").forEach((button) => button.addEventListener("click", () => {
    state.eventFilter = button.dataset.eventFilter;
    renderApp();
  }));
  document.querySelector("#create-event")?.addEventListener("click", () => renderEventForm());
  document.querySelector("#language-toggle")?.addEventListener("click", toggleLanguage);
  document.querySelector("#profile-form")?.addEventListener("submit", saveProfile);
  document.querySelector("#public-site-settings-form")?.addEventListener("submit", savePublicSiteSettings);
  document.querySelector("#profile-photo-input")?.addEventListener("change", uploadProfilePhoto);
  document.querySelectorAll("[data-branding-input]").forEach((input) => input.addEventListener("change", uploadBrandingImage));
  document.querySelectorAll("[data-branding-reset]").forEach((button) => button.addEventListener("click", () => resetBrandingImage(button.dataset.brandingReset)));
  document.querySelector("#invite-create-form")?.addEventListener("submit", createInvite);
  document.querySelector("#import-form")?.addEventListener("submit", importData);
  document.querySelector("#complete-backup-form")?.addEventListener("submit", downloadCompleteBackup);
  document.querySelector("#translation-export")?.addEventListener("click", exportTranslations);
  document.querySelector("#translation-import-form")?.addEventListener("submit", importTranslationsFile);
  document.querySelectorAll("[data-reset-member]").forEach((button) => button.addEventListener("click", () => createResetLink(Number(button.dataset.resetMember))));
  document.querySelectorAll("[data-member-role-form]").forEach((form) => form.addEventListener("submit", changeMemberRole));
  document.querySelector("#logout-button")?.addEventListener("click", logout);
}

async function toggleLanguage() {
  const locale = nextLocale();
  state.locale = locale;
  localStorage.setItem("parcos_locale", locale);
  if (state.member) {
    try {
      const result = await api("/api/profile", { method: "PATCH", body: JSON.stringify({
        displayName: state.member.displayName,
        bio: state.member.bio,
        preferredLocale: locale,
      }) });
      state.member = result.member;
    } catch (error) {
      showToast(error.message);
    }
  }
  await Promise.all([loadAreas(), loadBeds(), loadEvents(), loadActivities(), loadFeed(), loadTasks()]);
  if (state.selectedBed) state.selectedBed = await api(`/api/beds/${state.selectedBed.bed.id}`);
  renderApp();
}

async function loadAreas() {
  const result = await api("/api/areas");
  state.areas = result.areas;
  if (!state.areas.some((area) => area.id === state.selectedAreaId)) state.selectedAreaId = state.areas[0]?.id ?? null;
}

async function loadBeds() {
  const result = await api("/api/beds");
  state.beds = result.beds;
}

async function loadEvents() {
  const result = await api("/api/events");
  state.events = result.events;
}

async function loadActivities() {
  const result = await api("/api/activities");
  state.activities = result.activities;
}

async function loadFeed() {
  const result = await api("/api/feed");
  state.feed = result.posts;
  state.feedUnread = result.unreadCount || 0;
}

async function loadNotificationPreferences() {
  const result = await api("/api/notifications/preferences");
  state.notificationPreferences = result.preferences;
  if (!result.preferences.configured) {
    state.notificationPreferences.timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Brussels";
  }
  state.notificationPublicKey = result.publicKey;
}

async function loadTasks() {
  const result = await api("/api/tasks");
  state.tasks = result.tasks;
}

async function loadMembers() {
  if (!isCoordinator()) return;
  const result = await api("/api/members");
  state.members = result.members;
}

async function loadBranding() {
  const result = await api("/api/public/branding");
  state.branding = { ...state.branding, login: null, public: null, ...result.branding };
}

async function loadPublicSiteSummary() {
  const result = await api("/api/public/site");
  state.publicSite = { ...state.publicSite, ...result.site };
  if (result.site.parcName) state.parcName = result.site.parcName;
}

async function loadPublicSiteSettings() {
  if (state.member?.role !== "admin") return;
  const result = await api("/api/public-site-settings");
  state.publicSite = { ...state.publicSite, ...result.settings };
}

async function loadSystemInfo() {
  if (state.member?.role !== "admin") {
    state.systemInfo = { status: "idle", version: null, commit: null, builtAt: null, buildId: null, schemaVersion: null, uptimeSeconds: null, error: "" };
    return;
  }
  state.systemInfo = { status: "loading", version: null, commit: null, builtAt: null, buildId: null, schemaVersion: null, uptimeSeconds: null, error: "" };
  if (state.page === "management") renderApp();
  try {
    const result = await api("/api/admin/system-info");
    const sys = result?.system ?? {};
    const version = typeof sys.version === "string" && sys.version.trim() ? sys.version.trim() : null;
    const commit = typeof sys.commit === "string" && sys.commit.trim() ? sys.commit.trim() : null;
    const builtAt = typeof sys.builtAt === "string" && sys.builtAt.trim() ? sys.builtAt.trim() : null;
    const buildId = typeof sys.buildId === "string" && sys.buildId.trim() ? sys.buildId.trim() : null;
    const schemaVersion = Number.isInteger(sys.schemaVersion) ? sys.schemaVersion : null;
    const uptimeSeconds = Number.isInteger(sys.uptimeSeconds) ? sys.uptimeSeconds : null;
    state.systemInfo = { status: version ? "ready" : "unknown", version, commit, builtAt, buildId, schemaVersion, uptimeSeconds, error: "" };
  } catch (error) {
    state.systemInfo = { status: "error", version: null, commit: null, builtAt: null, buildId: null, schemaVersion: null, uptimeSeconds: null, error: error?.message || "" };
  }
  if (state.page === "management") renderApp();
}

function renderCreateTaskForm() {
  const areaOptions = state.areas.map((area) => `<option value="area:${area.id}">${escapeHtml(area.name)}</option>`).join("");
  const bedOptions = state.beds.map((bed) => `<option value="bed:${bed.id}">${escapeHtml(`${bed.code} - ${bed.crop || t("Planche disponible", "Available bed", "Beschikbaar bed")}`)}</option>`).join("");
  const eventOptions = state.events.filter((event) => !["cancelled", "completed"].includes(event.state))
    .map((event) => `<option value="event:${event.id}">${escapeHtml(event.title)}</option>`).join("");
  modalRoot.innerHTML = `<div class="modal-backdrop" data-close-modal><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="task-form-title"><div class="sheet-handle"></div><button class="sheet-close" data-close-modal aria-label="${t("Fermer", "Close", "Sluiten")}">×</button><div class="sheet-content form-sheet">
    <p class="eyebrow">${t("Coordination", "Coordination", "Coördinatie")}</p><h2 id="task-form-title">${t("Nouvelle tâche", "New task", "Nieuwe taak")}</h2>
    <form id="task-create-form" class="form-stack">
      <label>${t("Titre", "Title", "Titel")}<input name="title" maxlength="140" required autofocus></label>
      <label>${t("Détails facultatifs", "Optional details", "Optionele details")}<textarea name="description" maxlength="1000"></textarea></label>
      <div class="two-fields"><label>${t("Priorité", "Priority", "Prioriteit")}<select name="priority"><option value="normal">${t("Normale", "Normal", "Normaal")}</option><option value="urgent">${t("Urgente", "Urgent", "Dringend")}</option></select></label><label>${t("Échéance", "Due", "Deadline")}<input name="dueAt" type="datetime-local"></label></div>
      <label>${t("Lieu facultatif", "Optional location", "Optionele locatie")}<select name="location"><option value="">${t("Sans lieu", "No location", "Geen locatie")}</option>${areaOptions ? `<optgroup label="${t("Lieux", "Areas", "Gebieden")}">${areaOptions}</optgroup>` : ""}${bedOptions ? `<optgroup label="${t("Planches", "Beds", "Bedden")}">${bedOptions}</optgroup>` : ""}${eventOptions ? `<optgroup label="${t("Événements", "Events", "Evenementen")}">${eventOptions}</optgroup>` : ""}</select></label>
      <div class="button-row"><button type="button" class="button ghost" data-close-modal>${t("Annuler", "Cancel", "Annuleren")}</button><button class="button primary" type="submit">${t("Créer la tâche", "Create task", "Taak maken")}</button></div>
    </form>
  </div></section></div>`;
  bindModal();
  document.querySelector("#task-create-form").addEventListener("submit", createTask);
}

async function createTask(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const data = Object.fromEntries(new FormData(form));
  const payload = { title: data.title, description: data.description, priority: data.priority };
  if (data.dueAt) payload.dueAt = new Date(data.dueAt).toISOString();
  if (data.location) {
    const [kind, id] = data.location.split(":");
    payload[`${kind}Id`] = Number(id);
  }
  button.disabled = true;
  try {
    await api("/api/tasks", { method: "POST", body: JSON.stringify(payload) });
    await loadTasks();
    dismissModal();
    renderApp();
    showToast(t("Tâche créée.", "Task created.", "Taak gemaakt."));
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

async function updateTaskAction(button) {
  button.disabled = true;
  try {
    await api(`/api/tasks/${Number(button.dataset.taskId)}/${button.dataset.taskAction}`, { method: "POST", body: "{}" });
    await loadTasks();
    renderApp();
    showToast(button.dataset.taskAction === "claim"
      ? t("Tâche attribuée.", "Task claimed.", "Taak toegewezen.")
      : t("Tâche terminée.", "Task completed.", "Taak voltooid."));
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

async function savePublicSiteSettings(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const result = await api("/api/public-site-settings", {
      method: "PATCH",
      body: JSON.stringify({
        enabled: form.elements.enabled.checked,
        locale: currentLocale(),
        title: form.elements.title.value,
        philosophy: form.elements.philosophy.value,
      }),
    });
    state.publicSite = { ...state.publicSite, ...result.settings };
    renderApp();
    showToast(t("Page publique enregistrée.", "Public page saved.", "Publieke pagina opgeslagen."));
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

function renderQuickLog(preselectedBedId = null, preselectedType = "work") {
  const selectedId = preselectedBedId || state.selectedBed?.bed?.id || state.beds[0]?.id;
  const bedOptions = state.beds.map((bed) => `<option value="${bed.id}" ${bed.id === selectedId ? "selected" : ""}>${escapeHtml(`${bed.code} - ${bed.crop || t("Planche disponible", "Available bed")}`)}</option>`).join("");
  modalRoot.innerHTML = `<div class="modal-backdrop" data-close-modal><section class="sheet quick-log-sheet" role="dialog" aria-modal="true" aria-labelledby="quick-log-title"><div class="sheet-handle"></div><button class="sheet-close" data-close-modal aria-label="${t("Fermer", "Close")}">x</button><div class="sheet-content form-sheet">
    <p class="eyebrow">${t("Sur le terrain", "In the garden")}</p><h2 id="quick-log-title">${t("Ajouter au journal", "Add to log")}</h2>
    <form id="quick-log-form" class="form-stack quick-log-form">
      <fieldset class="log-type-picker"><legend>${t("Qu’avez-vous fait ou vu ?", "What did you do or see?")}</legend>${Object.entries(logTypeMeta).map(([value, meta]) => `<label><input type="radio" name="type" value="${value}" ${value === preselectedType ? "checked" : ""}><span class="activity-type-icon">${meta.icon}</span><strong>${escapeHtml(t(meta.fr, meta.en, meta.nl))}</strong></label>`).join("")}</fieldset>
      <label>${t("Planche", "Bed", "Bed")}<select name="bedId" required>${bedOptions}</select></label>
      <label>${t("En quelques mots", "In a few words")}<textarea name="note" maxlength="600" required autofocus placeholder="${t("Ex. Désherbage terminé, pucerons repérés…", "E.g. Weeding finished, aphids spotted...")}"></textarea></label>
      <label class="quick-photo-field">${t("Photo", "Photo")} <small>(${t("facultatif sauf pour une entrée Photo", "optional except for a Photo entry")})</small><input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label>
      <button class="button primary" type="submit">${t("Ajouter au journal", "Add to log")}</button>
    </form>
  </div></section></div>`;
  bindModal();
  document.querySelector("#quick-log-form")?.addEventListener("submit", submitQuickLog);
}

async function submitQuickLog(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const type = new FormData(form).get("type");
  const file = form.elements.photo.files[0];
  if (type === "photo" && !file) return showToast(t("Ajoutez une photo.", "Add a photo."));
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const dataUrl = file ? await compressPhoto(file) : null;
    await api(`/api/beds/${Number(form.elements.bedId.value)}/logs`, { method: "POST", body: JSON.stringify({
      type,
      note: form.elements.note.value,
      dataUrl,
    }) });
    await Promise.all([loadBeds(), loadActivities()]);
    dismissModal();
    renderApp();
    showToast(t("Ajouté au journal.", "Added to the log."));
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

async function submitFeedPost(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const file = form.elements.photo.files[0];
    const dataUrl = file ? await compressPhoto(file) : null;
    await api("/api/feed", { method: "POST", body: JSON.stringify({
      body: form.elements.body.value,
      type: form.elements.type.value,
      dataUrl,
    }) });
    await loadFeed();
    renderApp();
    showToast(t("Publication ajoutée.", "Post added.", "Bericht geplaatst."));
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

async function markFeedRead() {
  try {
    await api("/api/feed/read", { method: "POST", body: "{}" });
    state.feedUnread = 0;
    renderApp();
  } catch (error) {
    showToast(error.message);
  }
}

async function installApp() {
  if (!state.installPrompt) return;
  const prompt = state.installPrompt;
  state.installPrompt = null;
  await prompt.prompt();
  const choice = await prompt.userChoice;
  if (choice.outcome !== "accepted") renderApp();
}

function notificationPreferencesPayload() {
  const form = document.querySelector("#notification-preferences-form");
  return {
    deliveryTime: form?.elements.deliveryTime.value || state.notificationPreferences.deliveryTime,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || state.notificationPreferences.timeZone || "Europe/Brussels",
    categories: {
      feedPosts: Boolean(form?.elements.feedPosts.checked),
      feedReplies: Boolean(form?.elements.feedReplies.checked),
    },
  };
}

async function persistNotificationPreferences(payload = notificationPreferencesPayload()) {
  if (!payload.categories.feedPosts && !payload.categories.feedReplies) {
    throw new Error(t("Choisissez au moins une catégorie.", "Choose at least one category.", "Kies minstens één categorie."));
  }
  const result = await api("/api/notifications/preferences", { method: "PATCH", body: JSON.stringify(payload) });
  state.notificationPreferences = result.preferences;
  return result.preferences;
}

async function saveNotificationPreferences(event) {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    await persistNotificationPreferences();
    renderApp();
    showToast(t("Préférences enregistrées.", "Preferences saved.", "Voorkeuren opgeslagen."));
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

function applicationServerKey(value) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const bytes = atob(`${value.replace(/-/g, "+").replace(/_/g, "/")}${padding}`);
  return Uint8Array.from(bytes, (character) => character.charCodeAt(0));
}

async function enableNotifications() {
  const button = document.querySelector("#enable-notifications");
  if (button) button.disabled = true;
  try {
    if (!window.isSecureContext || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      throw new Error(t("Installez ParcOS et ouvrez-le via HTTPS pour activer les notifications.", "Install ParcOS and open it over HTTPS to enable notifications.", "Installeer ParcOS en open het via HTTPS om meldingen in te schakelen."));
    }
    const payload = notificationPreferencesPayload();
    if (!payload.categories.feedPosts && !payload.categories.feedReplies) {
      throw new Error(t("Choisissez au moins une catégorie.", "Choose at least one category.", "Kies minstens één categorie."));
    }
    const savePromise = persistNotificationPreferences(payload);
    const permissionPromise = Notification.permission === "granted"
      ? Promise.resolve("granted")
      : Notification.requestPermission();
    const [, permission] = await Promise.all([savePromise, permissionPromise]);
    if (permission !== "granted") {
      throw new Error(t("Autorisation non accordée. Vos préférences sont enregistrées, mais les notifications restent désactivées.", "Permission was not granted. Your preferences are saved, but notifications remain disabled.", "Geen toestemming verleend. Uw voorkeuren zijn opgeslagen, maar meldingen blijven uitgeschakeld."));
    }
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey(state.notificationPublicKey),
      });
    }
    const result = await api("/api/notifications/subscriptions", {
      method: "POST",
      body: JSON.stringify(subscription.toJSON()),
    });
    state.notificationPreferences = result.preferences;
    renderApp();
    showToast(t("Notifications activées.", "Notifications enabled.", "Meldingen ingeschakeld."));
  } catch (error) {
    if (button?.isConnected) button.disabled = false;
    renderApp();
    showToast(error.message);
  }
}

async function disableNotifications() {
  const button = document.querySelector("#disable-notifications");
  if (button) button.disabled = true;
  try {
    const result = await api("/api/notifications/subscriptions", { method: "DELETE", body: "{}" });
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager?.getSubscription();
      await subscription?.unsubscribe();
    }
    state.notificationPreferences = result.preferences;
    renderApp();
    showToast(t("Notifications désactivées.", "Notifications disabled.", "Meldingen uitgeschakeld."));
  } catch (error) {
    if (button?.isConnected) button.disabled = false;
    showToast(error.message);
  }
}

async function submitFeedReply(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    await api(`/api/feed/posts/${Number(form.dataset.feedReplyForm)}/replies`, {
      method: "POST",
      body: JSON.stringify({ body: form.elements.body.value }),
    });
    await loadFeed();
    renderApp();
    showToast(t("Réponse ajoutée.", "Reply added.", "Antwoord toegevoegd."));
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

async function deleteFeedPost(button) {
  if (!window.confirm(t("Supprimer cette publication et ses réponses ?", "Delete this post and its replies?", "Dit bericht en de antwoorden verwijderen?"))) return;
  button.disabled = true;
  try {
    await api(`/api/feed/posts/${Number(button.dataset.deleteFeedPost)}`, { method: "DELETE" });
    await loadFeed();
    renderApp();
    showToast(t("Publication supprimée.", "Post deleted.", "Bericht verwijderd."));
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

async function deleteFeedReply(button) {
  if (!window.confirm(t("Supprimer cette réponse ?", "Delete this reply?", "Dit antwoord verwijderen?"))) return;
  button.disabled = true;
  try {
    await api(`/api/feed/replies/${Number(button.dataset.deleteFeedReply)}`, { method: "DELETE" });
    await loadFeed();
    renderApp();
    showToast(t("Réponse supprimée.", "Reply deleted.", "Antwoord verwijderd."));
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

function renderAreasManager() {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-close-modal><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="areas-title"><div class="sheet-handle"></div><button class="sheet-close" data-close-modal aria-label="Fermer">×</button><div class="sheet-content form-sheet"><p class="eyebrow">Architecture du potager</p><h2 id="areas-title">Gérer les lieux</h2><p class="muted">Les lieux réservés restent entièrement invisibles aux membres, y compris leurs planches et leurs photos.</p>
    <div class="area-admin-list">${state.areas.map((area) => `<form class="area-admin-card" data-area-form="${area.id}"><div class="area-admin-heading"><span class="area-code">${escapeHtml(area.codePrefix)}</span><span><strong>${escapeHtml(area.name)}</strong><small>${area.bedCount} planche${area.bedCount === 1 ? "" : "s"}</small></span></div><div class="two-fields"><label>Nom<input name="name" value="${escapeHtml(area.name)}" required></label><label>Préfixe<input name="codePrefix" value="${escapeHtml(area.codePrefix)}" maxlength="6" required></label></div><label>Description<textarea name="description" maxlength="800">${escapeHtml(area.description)}</textarea></label><label>Repère sur place<input name="locationHint" value="${escapeHtml(area.locationHint)}"></label><label class="access-toggle"><input name="membersCanAccess" type="checkbox" ${area.membersCanAccess ? "checked" : ""}><span><strong>Accessible aux membres</strong><small>Si désactivé, seuls les coordinateurs voient ce lieu.</small></span></label><button class="button secondary" type="submit">Enregistrer ${escapeHtml(area.name)}</button></form>`).join("")}</div>
    <form id="area-create-form" class="form-stack new-area-form"><div><p class="eyebrow">Nouveau</p><h3>Ajouter un lieu</h3></div><div class="two-fields"><label>Nom<input name="name" required placeholder="Ex. Verger"></label><label>Préfixe<input name="codePrefix" required minlength="2" maxlength="6" placeholder="VG"></label></div><label>Description<textarea name="description" maxlength="800"></textarea></label><label>Repère sur place<input name="locationHint"></label><label class="access-toggle"><input name="membersCanAccess" type="checkbox" checked><span><strong>Accessible aux membres</strong><small>Vous pourrez modifier cet accès plus tard.</small></span></label><button class="button primary" type="submit">Ajouter le lieu</button></form>
  </div></section></div>`;
  bindModal();
  document.querySelectorAll("[data-area-form]").forEach((form) => form.addEventListener("submit", saveArea));
  document.querySelector("#area-create-form").addEventListener("submit", createArea);
}

async function saveArea(submitEvent) {
  submitEvent.preventDefault();
  const form = submitEvent.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  data.membersCanAccess = form.elements.membersCanAccess.checked;
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    await api(`/api/areas/${form.dataset.areaForm}`, { method: "PATCH", body: JSON.stringify(data) });
    await Promise.all([loadAreas(), loadBeds()]);
    renderAreasManager();
    showToast("Lieu mis à jour.");
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

async function createArea(submitEvent) {
  submitEvent.preventDefault();
  const form = submitEvent.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  data.membersCanAccess = form.elements.membersCanAccess.checked;
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const result = await api("/api/areas", { method: "POST", body: JSON.stringify(data) });
    await Promise.all([loadAreas(), loadBeds()]);
    state.selectedAreaId = result.area.id;
    renderAreasManager();
    showToast("Nouveau lieu ajouté.");
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

function renderCreateBedForm() {
  const area = state.areas.find((item) => item.id === state.selectedAreaId);
  if (!area) return;
  modalRoot.innerHTML = `<div class="modal-backdrop" data-close-modal><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="new-bed-title"><div class="sheet-handle"></div><button class="sheet-close" data-close-modal aria-label="Fermer">×</button><div class="sheet-content form-sheet"><p class="eyebrow">${escapeHtml(area.name)}</p><h2 id="new-bed-title">Ajouter une planche</h2><p class="muted">Le prochain numéro et le code ${escapeHtml(area.codePrefix)} seront proposés automatiquement.</p><form id="bed-create-form" class="form-stack bed-edit-form"><div class="two-fields"><label>Numéro <small>(automatique si vide)</small><input name="number" type="number" min="1" max="999" placeholder="${area.bedCount + 1}"></label><label>Code <small>(facultatif)</small><input name="code" maxlength="16" placeholder="${escapeHtml(area.codePrefix)}-${String(area.bedCount + 1).padStart(2, "0")}"></label></div><div class="two-fields"><label>Culture<input name="crop" placeholder="Ex. Tomates"></label><label>Variété<input name="variety"></label></div><label>État<select name="status">${Object.keys(statusMeta).map((value) => `<option value="${value}" ${value === "unknown" ? "selected" : ""}>${escapeHtml(statusMetaFor(value).label)}</option>`).join("")}</select></label><label>Note du potager<textarea name="note"></textarea></label><div class="button-row"><button type="button" class="button ghost" id="cancel-bed-create">Annuler</button><button class="button primary" type="submit">Ajouter la planche</button></div></form></div></section></div>`;
  bindModal();
  document.querySelector("#cancel-bed-create").addEventListener("click", dismissModal);
  document.querySelector("#bed-create-form").addEventListener("submit", createBed);
  applyTranslations(modalRoot);
}

async function createBed(submitEvent) {
  submitEvent.preventDefault();
  const form = submitEvent.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const result = await api(`/api/areas/${state.selectedAreaId}/beds`, { method: "POST", body: JSON.stringify(data) });
    await Promise.all([loadAreas(), loadBeds()]);
    dismissModal();
    renderApp();
    showToast(`Planche ${result.bed.code} ajoutée.`);
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

async function openEvent(id) {
  modalRoot.innerHTML = `<div class="modal-backdrop"><section class="sheet loading-sheet"><div class="sheet-handle"></div><p>Ouverture de l’événement…</p></section></div>`;
  try {
    state.selectedEvent = await api(`/api/events/${id}`);
    renderEventSheet();
  } catch (error) {
    modalRoot.innerHTML = "";
    showToast(error.message);
  }
}

function renderEventSheet() {
  const { event, registrations = [] } = state.selectedEvent;
  const meta = eventTypeMetaFor(event.type);
  const coverUrl = eventCoverUrl(event);
  const registration = event.registration;
  const activeRegistration = registration && registration.status !== "cancelled";
  const capacity = event.capacity === null ? `${event.attendeeCount} participant${event.attendeeCount === 1 ? "" : "s"}` : `${event.attendeeCount} participant${event.attendeeCount === 1 ? "" : "s"} · ${event.spotsRemaining} place${event.spotsRemaining === 1 ? "" : "s"} libre${event.spotsRemaining === 1 ? "" : "s"}`;
  modalRoot.innerHTML = `<div class="modal-backdrop" data-close-modal><section class="sheet event-sheet" role="dialog" aria-modal="true" aria-labelledby="event-title"><div class="sheet-handle"></div><button class="sheet-close" data-close-modal aria-label="Fermer">×</button>
    <div class="event-sheet-hero type-${event.type} ${coverUrl ? "permanence-cover" : ""}">${coverUrl ? `<img class="event-hero-image" src="${escapeHtml(coverUrl)}" alt="">` : ""}<span class="event-hero-icon">${meta.icon}</span><div><span class="event-type-label">${escapeHtml(meta.label)}</span><h2 id="event-title">${escapeHtml(event.title)}</h2></div></div>
    <div class="sheet-content">
      ${event.state !== "published" ? `<div class="event-state-banner ${event.state}"><strong>${escapeHtml(eventStateLabel(event.state))}</strong><span>${event.state === "cancelled" ? t("Ce rendez-vous n’aura pas lieu.", "This event will not take place.") : event.state === "draft" ? t("Visible uniquement par l’équipe de coordination.", "Visible only to the coordination team.") : t("Ce rendez-vous est terminé.", "This event is complete.")}</span></div>` : ""}
      <div class="event-facts"><div><span>□</span><p><small>Date et heure</small><strong>${escapeHtml(formatEventDate(event.startsAt))}</strong><b>${escapeHtml(formatTime(event.startsAt))}–${escapeHtml(formatTime(event.endsAt))}</b></p></div><div><span>⌖</span><p><small>Lieu</small><strong>${escapeHtml(event.location)}</strong><b>${escapeHtml(capacity)}</b></p></div></div>
      ${event.description ? `<div class="detail-section"><h3>Au programme</h3><p>${escapeHtml(event.description)}</p></div>` : ""}
      ${event.preparationNote ? `<div class="event-note"><small>À prévoir</small><p>${escapeHtml(event.preparationNote)}</p></div>` : ""}
      ${event.accessibilityNote ? `<div class="event-note accessibility"><small>Accessibilité</small><p>${escapeHtml(event.accessibilityNote)}</p></div>` : ""}
      ${event.state === "published" ? `<div class="event-registration-actions">${activeRegistration ? `<button class="button secondary" id="edit-registration">${registration.status === "waitlisted" ? "Modifier ma demande" : `Inscrit · ${registration.partySize} personne${registration.partySize === 1 ? "" : "s"}`}</button><button class="button ghost" id="cancel-registration">Me désinscrire</button>` : '<button class="button primary" id="join-event">Je participe</button>'}<a class="button ghost" href="/api/events/${event.id}/calendar.ics" download>Ajouter au calendrier</a></div>` : ""}
      <button class="button ghost share-event-button" id="share-event">Partager le rendez-vous</button>
      ${isCoordinator() ? `<div class="coordinator-event-tools"><button class="button secondary" id="edit-event">Modifier l’événement</button></div>` : ""}
      <div class="detail-section attendee-list"><h3>Participants (${registrations.length})</h3>${registrations.length ? registrations.map((entry) => `<div class="attendee-row"><span class="avatar-button">${avatarContent({ displayName: entry.memberName, avatarUrl: entry.avatarUrl })}</span><span><strong>${escapeHtml(entry.memberName)}</strong><small>${entry.partySize} personne${entry.partySize === 1 ? "" : "s"} · ${entry.status === "waitlisted" ? "liste d’attente" : "inscrit"}${entry.public ? " · public" : ""}</small></span></div>`).join("") : '<p class="muted">Aucune inscription pour le moment.</p>'}</div>
    </div></section></div>`;
  bindModal();
  document.querySelector("#join-event")?.addEventListener("click", joinEventQuick);
  document.querySelector("#edit-registration")?.addEventListener("click", renderRegistrationForm);
  document.querySelector("#cancel-registration")?.addEventListener("click", cancelEventRegistration);
  document.querySelector("#edit-event")?.addEventListener("click", () => renderEventForm(event));
  document.querySelector("#share-event")?.addEventListener("click", shareEvent);
  applyTranslations(modalRoot);
}

async function joinEventQuick() {
  const button = document.querySelector("#join-event");
  button.disabled = true;
  try {
    const result = await api(`/api/events/${state.selectedEvent.event.id}/registration`, { method: "POST", body: JSON.stringify({ adults: 1 }) });
    await loadEvents();
    state.selectedEvent = await api(`/api/events/${result.event.id}`);
    renderEventSheet();
    showToast(result.event.registration.status === "waitlisted" ? "Vous êtes sur la liste d’attente." : "Votre participation est confirmée.");
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

function renderRegistrationForm() {
  const event = state.selectedEvent.event;
  const registration = event.registration || { adults: 1, teenagers: 0, children: 0, youngChildren: 0 };
  modalRoot.innerHTML = `<div class="modal-backdrop" data-close-modal><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="registration-title"><div class="sheet-handle"></div><button class="sheet-close" data-close-modal aria-label="Fermer">×</button><div class="sheet-content form-sheet"><p class="eyebrow">${escapeHtml(event.title)}</p><h2 id="registration-title">Qui vient avec vous ?</h2><p class="muted">Nous comptons uniquement les groupes d’âge, sans demander le nom des enfants.</p><form id="registration-form" class="form-stack event-form"><div class="registration-counts">${[["adults", "Adultes", "18 ans et +"], ["teenagers", "Ados", "13–17 ans"], ["children", "Enfants", "6–12 ans"], ["youngChildren", "Petits", "0–5 ans"]].map(([name, label, hint]) => `<label><span>${label}<small>${hint}</small></span><input name="${name}" type="number" min="0" max="20" value="${registration[name]}"></label>`).join("")}</div><div class="button-row"><button type="button" class="button ghost" id="back-to-event">Retour</button><button class="button primary" type="submit">Confirmer</button></div></form></div></section></div>`;
  bindModal();
  document.querySelector("#back-to-event").addEventListener("click", renderEventSheet);
  document.querySelector("#registration-form").addEventListener("submit", saveEventRegistration);
  applyTranslations(modalRoot);
}

async function saveEventRegistration(submitEvent) {
  submitEvent.preventDefault();
  const form = submitEvent.currentTarget;
  const data = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, Number(value)]));
  form.querySelector("button[type=submit]").disabled = true;
  try {
    const result = await api(`/api/events/${state.selectedEvent.event.id}/registration`, { method: "POST", body: JSON.stringify(data) });
    await loadEvents();
    state.selectedEvent = await api(`/api/events/${result.event.id}`);
    renderEventSheet();
    showToast(result.event.registration.status === "waitlisted" ? "Inscription placée sur liste d’attente." : "Inscription mise à jour.");
  } catch (error) {
    form.querySelector("button[type=submit]").disabled = false;
    showToast(error.message);
  }
}

async function cancelEventRegistration() {
  try {
    const eventId = state.selectedEvent.event.id;
    await api(`/api/events/${eventId}/registration`, { method: "DELETE" });
    await loadEvents();
    state.selectedEvent = await api(`/api/events/${eventId}`);
    renderEventSheet();
    showToast("Votre inscription est annulée.");
  } catch (error) {
    showToast(error.message);
  }
}

async function shareEvent() {
  const event = state.selectedEvent.event;
  const url = event.audience === "public"
    ? `${location.origin}/public?event=${event.id}`
    : `${location.origin}/?event=${event.id}`;
  const text = `${event.title} — ${formatEventDate(event.startsAt)} à ${formatTime(event.startsAt)}, ${event.location}`;
  try {
    if (navigator.share) await navigator.share({ title: event.title, text, url });
    else {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      showToast("Lien de l’événement copié.");
    }
  } catch (error) {
    if (error.name !== "AbortError") showToast("Impossible de partager cet événement.");
  }
}

function renderEventForm(event = null) {
  const start = event ? new Date(event.startsAt) : new Date(Date.now() + 7 * 86400_000);
  if (!event) start.setHours(10, 0, 0, 0);
  const end = event ? new Date(event.endsAt) : new Date(start.getTime() + 2 * 3600_000);
  modalRoot.innerHTML = `<div class="modal-backdrop" data-close-modal><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="event-form-title"><div class="sheet-handle"></div><button class="sheet-close" data-close-modal aria-label="Fermer">×</button><div class="sheet-content form-sheet"><p class="eyebrow">Coordination</p><h2 id="event-form-title">${event ? "Modifier l’événement" : "Nouveau rendez-vous"}</h2><form id="event-form" class="form-stack event-form">
    <label>Titre<input name="title" maxlength="140" required value="${escapeHtml(event?.title || "")}" placeholder="Ex. Désherbage collectif"></label>
    <div class="two-fields"><label>Début<input name="startsAt" type="datetime-local" required value="${datetimeLocalValue(start)}"></label><label>Fin<input name="endsAt" type="datetime-local" required value="${datetimeLocalValue(end)}"></label></div>
    <div class="two-fields"><label>Type<select name="type">${Object.keys(eventTypeMeta).map((value) => `<option value="${value}" ${event?.type === value ? "selected" : ""}>${escapeHtml(eventTypeMetaFor(value).label)}</option>`).join("")}</select></label><label>Capacité <small>(vide = illimitée)</small><input name="capacity" type="number" min="1" max="1000" value="${escapeHtml(event?.capacity ?? "")}"></label></div>
    <label>Lieu<input name="location" maxlength="180" required value="${escapeHtml(event?.location || "Grand Potager")}"></label>
    <label>Description<textarea name="description" maxlength="3000" placeholder="Que va-t-on faire ?">${escapeHtml(event?.description || "")}</textarea></label>
    <label>À prévoir<textarea name="preparationNote" maxlength="1000" placeholder="Gants, vêtements, matériel…">${escapeHtml(event?.preparationNote || "")}</textarea></label>
    <label>Accessibilité<textarea name="accessibilityNote" maxlength="1000" placeholder="Accès, besoins particuliers…">${escapeHtml(event?.accessibilityNote || "")}</textarea></label>
    <div class="two-fields"><label>Visibilité<select name="audience"><option value="members" ${!event || event.audience === "members" ? "selected" : ""}>Tous les membres</option><option value="public" ${event?.audience === "public" ? "selected" : ""}>Public avec lien</option><option value="coordinators" ${event?.audience === "coordinators" ? "selected" : ""}>Coordinateurs</option></select></label><label>État<select name="state">${Object.keys(eventStateLabels).map((value) => `<option value="${value}" ${(event?.state || "draft") === value ? "selected" : ""}>${escapeHtml(eventStateLabel(value))}</option>`).join("")}</select></label></div>
    <p class="privacy-note">${t("Par défaut, un nouvel événement est un brouillon réservé aux membres. Il ne devient public que si vous choisissez Public puis Publié.", "New events default to members-only drafts. They become public only when you choose Public and Published.", "Nieuwe evenementen zijn standaard concepten voor leden. Ze worden pas openbaar als u Openbaar en Gepubliceerd kiest.")}</p>
    <div class="button-row"><button type="button" class="button ghost" id="cancel-event-form">Annuler</button><button class="button primary" type="submit">${event ? "Enregistrer" : "Publier"}</button></div>
  </form></div></section></div>`;
  bindModal();
  document.querySelector("#cancel-event-form").addEventListener("click", () => event ? renderEventSheet() : dismissModal());
  document.querySelector("#event-form").addEventListener("submit", (submitEvent) => saveEvent(submitEvent, event));
  applyTranslations(modalRoot);
}

async function saveEvent(submitEvent, existing) {
  submitEvent.preventDefault();
  const form = submitEvent.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  data.startsAt = new Date(data.startsAt).toISOString();
  data.endsAt = new Date(data.endsAt).toISOString();
  data.capacity = data.capacity ? Number(data.capacity) : null;
  form.querySelector("button[type=submit]").disabled = true;
  try {
    const path = existing ? `/api/events/${existing.id}` : "/api/events";
    const result = await api(path, { method: existing ? "PATCH" : "POST", body: JSON.stringify(data) });
    await loadEvents();
    state.selectedEvent = await api(`/api/events/${result.event.id}`);
    renderEventSheet();
    showToast(existing ? "Événement mis à jour." : "Événement publié dans l’agenda.");
  } catch (error) {
    form.querySelector("button[type=submit]").disabled = false;
    showToast(error.message);
  }
}

async function openBed(id) {
  modalRoot.innerHTML = `<div class="modal-backdrop"><section class="sheet loading-sheet"><div class="sheet-handle"></div><p>Ouverture de la planche…</p></section></div>`;
  try {
    const result = await api(`/api/beds/${id}`);
    state.selectedBed = result;
    renderBedSheet();
  } catch (error) {
    modalRoot.innerHTML = "";
    showToast(error.message);
  }
}

function renderBedSheet(editing = false) {
  const { bed, activities, notes = [], harvests = [], howToVideos = [] } = state.selectedBed;
  const status = statusMetaFor(bed.status);
  const harvestForm = `<form id="harvest-form" class="form-stack harvest-form">
    <div class="two-fields"><label>${t("Quantité récoltée", "Harvested quantity")}<input name="quantity" maxlength="120" placeholder="${t("Ex. 2 paniers de tomates", "E.g. 2 baskets of tomatoes")}"></label><label>${t("Photo", "Photo")}<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" required></label></div>
    <label>${t("Commentaire", "Comment")}<textarea name="note" maxlength="600" placeholder="${t("Ex. À partager en priorité aujourd'hui.", "E.g. Share first today.")}"></textarea></label>
    <button class="button secondary" type="submit">${t("Ajouter cette récolte", "Add this harvest")}</button>
  </form>`;
  const howToForm = isCoordinator() ? `<form id="how-to-form" class="form-stack how-to-form">
    <div class="two-fields"><label>${t("Titre", "Title")}<input name="title" maxlength="140" placeholder="${t("Ex. Tailler les tomates", "E.g. Pruning tomatoes")}"></label><label>${t("Lien YouTube", "YouTube link")}<input name="url" type="url" placeholder="https://youtu.be/..." required></label></div>
    <label>${t("Note", "Note")}<textarea name="note" maxlength="600" placeholder="${t("Pourquoi cette vidéo est utile ici ?", "Why is this video useful here?")}"></textarea></label>
    <button class="button secondary" type="submit">${t("Ajouter le tuto", "Add tutorial")}</button>
  </form>` : "";
  const quickActions = bedQuickActionTypes.map((type) => {
    const meta = logTypeMeta[type];
    return `<button class="bed-action-button" type="button" data-bed-action="${type}"><span class="activity-type-icon">${meta.icon}</span><strong>${escapeHtml(t(meta.fr, meta.en, meta.nl))}</strong></button>`;
  }).join("");
  const noteList = notes.length ? notes.map(bedNoteCard).join("") : `<p class="muted">${t("Aucune note pour le moment.", "No notes yet.")}</p>`;
  modalRoot.innerHTML = `<div class="modal-backdrop" data-close-modal><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="bed-title"><div class="sheet-handle"></div><button class="sheet-close" data-close-modal aria-label="Fermer">x</button>
    <div class="bed-sheet-photo">${thumbnail(bed, true)}<span class="large-number">${escapeHtml(String(bed.number).padStart(2, "0"))}</span></div>
    <div class="sheet-content">
      <div class="bed-identifier">${escapeHtml(bed.code)}</div>
      <a class="button secondary" href="#/garden-plan/beds/${bed.id}">${t("Mesures et plan", "Measurements and map", "Metingen en kaart")}</a>
      <div class="detail-title"><div class="detail-title-copy"><h2 id="bed-title">${escapeHtml(bed.crop || t("Planche disponible", "Available bed"))}</h2><p>${escapeHtml(bed.variety || t("Aucune culture renseignée", "No crop listed"))}</p><span class="status-badge ${status.tone}">${escapeHtml(status.label)}</span></div>${isCoordinator() && !editing ? `<div class="detail-title-actions"><button class="round-tool-button" id="edit-bed-button" type="button" aria-label="${t("Modifier la planche", "Edit bed")}" title="${t("Modifier la planche", "Edit bed")}">${editIcon()}</button><label class="round-tool-button file-button" aria-label="${t("Ajouter une photo", "Add a photo")}" title="${t("Ajouter une photo", "Add a photo")}">${cameraIcon()}<input id="bed-photo-input" type="file" accept="image/jpeg,image/png,image/webp"></label></div>` : ""}</div>
      ${!editing ? `<div class="bed-actions"><div class="section-heading compact"><div><p class="eyebrow">${t("Action rapide", "Quick action", "Snelle actie")}</p><h3>${t("Que venez-vous de faire ?", "What did you just do?", "Wat hebt u net gedaan?")}</h3></div></div><div class="bed-action-grid">${quickActions}</div></div>` : ""}
      ${editing ? bedEditForm(bed) : `<div class="detail-section note-section"><div class="section-heading compact"><div><p class="eyebrow">${t("Notes", "Notes")}</p><h3>${t("Commentaires horodatés", "Timestamped comments")}</h3></div><span class="count-pill">${notes.length}</span></div><div class="note-list">${noteList}</div></div>${bed.harvestNote ? `<div class="harvest-note"><small>${t("Dernière consigne de récolte", "Latest harvest instruction")}</small><p>${escapeHtml(bed.harvestNote)}</p></div>` : ""}
      <div class="detail-section harvest-section"><div class="section-heading compact"><div><p class="eyebrow">${t("Récoltes", "Harvests")}</p><h3>${t("Photos et partages", "Photos and shares")}</h3></div><span class="count-pill">${harvests.length}</span></div>${harvestForm}<div class="harvest-list">${harvests.length ? harvests.map(harvestCard).join("") : `<p class="muted">${t("Aucune récolte ajoutée pour le moment.", "No harvests added yet.")}</p>`}</div></div>
      <div class="detail-section how-to-section"><div class="section-heading compact"><div><p class="eyebrow">${t("Savoir-faire", "How-tos")}</p><h3>${t("Tutos vidéo", "Video tutorials")}</h3></div></div>${howToForm}<div class="how-to-list">${howToVideos.length ? howToVideos.map(howToVideoCard).join("") : `<p class="muted">${t("Aucun tuto lié à cette planche.", "No tutorial linked to this bed.")}</p>`}</div></div>`}
      ${!editing ? `<div class="detail-section history"><h3>${t("Journal de la planche", "Bed history")}</h3>${activities.length ? activities.map((activity) => `<div class="activity"><i></i><span><strong>${escapeHtml(activity.note || t("Mise à jour", "Update"))}</strong><small>${escapeHtml(activity.memberName || t("Membre", "Member"))} - ${escapeHtml(relativeDate(activity.createdAt))}</small></span></div>`).join("") : `<p class="muted">${t("Aucune activité enregistrée.", "No activity recorded.")}</p>`}</div>` : ""}
    </div>
  </section></div>`;
  bindModal();
  document.querySelector("#edit-bed-button")?.addEventListener("click", () => renderBedSheet(true));
  document.querySelector("#cancel-edit")?.addEventListener("click", () => renderBedSheet(false));
  document.querySelector("#bed-edit-form")?.addEventListener("submit", saveBed);
  document.querySelector("#bed-photo-input")?.addEventListener("change", uploadBedPhoto);
  document.querySelectorAll("[data-bed-action]").forEach((button) => button.addEventListener("click", () => renderQuickLog(bed.id, button.dataset.bedAction)));
  document.querySelector("#harvest-form")?.addEventListener("submit", submitHarvest);
  document.querySelector("#how-to-form")?.addEventListener("submit", addHowToVideo);
}

function bedEditForm(bed) {
  return `<form id="bed-edit-form" class="form-stack bed-edit-form">
    <div class="two-fields"><label>${t("Culture", "Crop")}<input name="crop" value="${escapeHtml(bed.crop || "")}" placeholder="${t("Ex. Tomates", "E.g. Tomatoes")}"></label><label>${t("Variété", "Variety")}<input name="variety" value="${escapeHtml(bed.variety || "")}"></label></div>
    <label>${t("État", "Status")}<select name="status">${Object.keys(statusMeta).map((value) => `<option value="${value}" ${bed.status === value ? "selected" : ""}>${escapeHtml(statusMetaFor(value).label)}</option>`).join("")}</select></label>
    <label>${t("Note du potager", "Garden note")}<textarea name="note">${escapeHtml(bed.note || "")}</textarea></label>
    <label>${t("Consigne de récolte", "Harvest instruction")}<textarea name="harvestNote">${escapeHtml(bed.harvestNote || "")}</textarea></label>
    <label>${t("Note pour le journal", "Activity note")}<input name="activityNote" placeholder="${t("Ex. Désherbage terminé", "E.g. Weeding completed")}"></label>
    <div class="button-row"><button type="button" class="button ghost" id="cancel-edit">${t("Annuler", "Cancel")}</button><button class="button primary" type="submit">${t("Enregistrer", "Save")}</button></div>
  </form>`;
}

function bindModal() {
  document.querySelectorAll("[data-close-modal]").forEach((element) => element.addEventListener("click", (event) => {
    if (event.currentTarget === event.target || event.currentTarget.classList.contains("sheet-close")) {
      dismissModal();
    }
  }));
  document.removeEventListener("keydown", closeOnEscape);
  document.addEventListener("keydown", closeOnEscape);
}

function dismissModal() {
  modalRoot.innerHTML = "";
  state.selectedBed = null;
  state.selectedEvent = null;
  document.removeEventListener("keydown", closeOnEscape);
}

function closeOnEscape(event) {
  if (event.key === "Escape") dismissModal();
}

async function saveBed(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    await api(`/api/beds/${state.selectedBed.bed.id}`, { method: "PATCH", body: JSON.stringify(data) });
    await loadBeds();
    const refreshed = await api(`/api/beds/${state.selectedBed.bed.id}`);
    state.selectedBed = refreshed;
    renderBedSheet(false);
    showToast("Planche mise à jour.");
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

async function compressPhoto(file, max = 1600, quality = 0.82) {
  if (file.size > 15 * 1024 * 1024) throw new Error("La photo d’origine est trop volumineuse.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", quality);
}

async function uploadProfilePhoto(event) {
  const file = event.target.files[0];
  if (!file) return;
  const label = event.target.closest("label");
  label.classList.add("working");
  try {
    const dataUrl = await compressPhoto(file, 800, 0.8);
    const result = await api("/api/profile/avatar", { method: "POST", body: JSON.stringify({ dataUrl }) });
    state.member = result.member;
    if (isCoordinator()) await loadMembers();
    renderApp();
    showToast("Photo de profil enregistrée.");
  } catch (error) {
    label.classList.remove("working");
    showToast(error.message);
  }
}

async function uploadBrandingImage(event) {
  const file = event.target.files[0];
  if (!file) return;
  const kind = event.target.dataset.brandingInput;
  const setting = event.target.closest(".branding-setting");
  setting?.classList.add("working");
  try {
    const dataUrl = await compressPhoto(file, 2000, 0.85);
    const result = await api(`/api/branding/${kind}`, { method: "POST", body: JSON.stringify({ dataUrl }) });
    state.branding = { ...state.branding, ...result.branding };
    renderApp();
    showToast(t("Image de l’application enregistrée.", "App image saved."));
  } catch (error) {
    setting?.classList.remove("working");
    showToast(error.message);
  }
}

async function resetBrandingImage(kind) {
  const setting = document.querySelector(`[data-branding-kind="${kind}"]`);
  setting?.classList.add("working");
  try {
    const result = await api(`/api/branding/${kind}`, { method: "DELETE", body: "{}" });
    state.branding = { ...state.branding, ...result.branding };
    renderApp();
    showToast(t("Image neutre rétablie.", "Neutral image restored."));
  } catch (error) {
    setting?.classList.remove("working");
    showToast(error.message);
  }
}

async function uploadBedPhoto(event) {
  const file = event.target.files[0];
  if (!file) return;
  const label = event.target.closest("label");
  label.classList.add("working");
  try {
    const dataUrl = await compressPhoto(file);
    await api(`/api/beds/${state.selectedBed.bed.id}/photos`, { method: "POST", body: JSON.stringify({ dataUrl }) });
    await loadBeds();
    state.selectedBed = await api(`/api/beds/${state.selectedBed.bed.id}`);
    renderBedSheet(false);
    showToast("Photo ajoutée.");
  } catch (error) {
    label.classList.remove("working");
    showToast(error.message);
  }
}

async function submitHarvest(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const file = form.elements.photo.files[0];
  if (!file) return showToast("Ajoutez une photo de la recolte.");
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const dataUrl = await compressPhoto(file);
    await api(`/api/beds/${state.selectedBed.bed.id}/harvests`, {
      method: "POST",
      body: JSON.stringify({
        dataUrl,
        quantity: form.elements.quantity.value,
        note: form.elements.note.value,
      }),
    });
    await loadBeds();
    state.selectedBed = await api(`/api/beds/${state.selectedBed.bed.id}`);
    renderBedSheet(false);
    showToast("Recolte ajoutee.");
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

async function addHowToVideo(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    await api(`/api/beds/${state.selectedBed.bed.id}/how-tos`, {
      method: "POST",
      body: JSON.stringify({
        title: form.elements.title.value,
        url: form.elements.url.value,
        note: form.elements.note.value,
      }),
    });
    state.selectedBed = await api(`/api/beds/${state.selectedBed.bed.id}`);
    renderBedSheet(false);
    showToast("Tuto ajoute.");
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

async function saveProfile(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  try {
    const result = await api("/api/profile", { method: "PATCH", body: JSON.stringify(data) });
    state.member = result.member;
    state.locale = result.member.preferredLocale;
    localStorage.setItem("parcos_locale", state.locale);
    await Promise.all([loadAreas(), loadBeds(), loadEvents(), loadActivities(), loadFeed(), loadTasks()]);
    renderApp();
    showToast(t("Profil enregistré.", "Profile saved."));
  } catch (error) {
    showToast(error.message);
  }
}

async function createInvite(event) {
  event.preventDefault();
  const role = new FormData(event.currentTarget).get("role");
  const resultBox = document.querySelector("#invite-result");
  try {
    const result = await api("/api/invites", { method: "POST", body: JSON.stringify({ role }) });
    resultBox.innerHTML = `<div class="invite-result"><small>Lien valable jusqu’au ${escapeHtml(formatDate(result.expiresAt, { day: "numeric", month: "long" }))}</small><input value="${escapeHtml(result.inviteUrl)}" readonly><button type="button" class="button primary" id="copy-invite">Copier le lien</button></div>`;
    document.querySelector("#copy-invite").addEventListener("click", async () => {
      await navigator.clipboard.writeText(result.inviteUrl);
      showToast("Lien d’invitation copié.");
    });
  } catch (error) {
    showToast(error.message);
  }
}

function parseDelimited(text) {
  const delimiter = text.includes("\t") && !text.includes(",") ? "\t" : ",";
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const next = text[index + 1];
    if (character === '"' && quoted && next === '"') {
      field += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === delimiter && !quoted) {
      row.push(field);
      field = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && next === "\n") index += 1;
      row.push(field);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  row.push(field);
  if (row.some((value) => value.trim())) rows.push(row);
  if (rows.length < 2) throw new Error("Le fichier doit contenir une ligne d’en-têtes et au moins une ligne de données.");
  const headers = rows[0].map((header) => header.trim());
  return rows.slice(1).map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
}

async function exportTranslations() {
  const button = document.querySelector("#translation-export");
  button.disabled = true;
  try {
    const response = await fetch("/api/translations/export", {
      headers: { "X-Parcos-Locale": currentLocale() },
      credentials: "same-origin",
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || t("Impossible d’exporter les traductions.", "Could not export translations."));
    }
    const blob = await response.blob();
    const disposition = response.headers.get("content-disposition") || "";
    const filename = /filename=([^;]+)/i.exec(disposition)?.[1]?.replace(/^"|"$/g, "") || `parcos-translations-${new Date().toISOString()}.json`;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    showToast(t("Fichier de traduction téléchargé.", "Translation file downloaded."));
  } catch (error) {
    showToast(error.message);
  } finally {
    button.disabled = false;
  }
}

async function downloadCompleteBackup(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const resultBox = document.querySelector("#backup-result");
  const currentPassword = new FormData(form).get("currentPassword");
  button.disabled = true;
  resultBox.innerHTML = "";
  try {
    const response = await fetch("/api/backups/complete", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": state.csrfToken,
        "X-Parcos-Locale": currentLocale(),
      },
      credentials: "same-origin",
      body: JSON.stringify({ currentPassword }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || t("Impossible de créer la sauvegarde.", "Could not create the backup.", "De back-up kon niet worden gemaakt."));
    }
    const blob = await response.blob();
    const disposition = response.headers.get("content-disposition") || "";
    const filename = /filename="([^"]+)"/i.exec(disposition)?.[1] || "parcos-backup.tar.gz";
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    form.reset();
    resultBox.innerHTML = `<div class="invite-result"><small>${t("Sauvegarde téléchargée", "Backup downloaded", "Back-up gedownload")}</small><p>${t("Conservez ce fichier privé dans un emplacement sûr.", "Keep this private file in a secure location.", "Bewaar dit privébestand op een veilige plaats.")}</p></div>`;
  } catch (error) {
    resultBox.innerHTML = `<div class="form-error">${escapeHtml(error.message)}</div>`;
  } finally {
    button.disabled = false;
  }
}

async function importTranslationsFile(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const resultBox = document.querySelector("#translation-result");
  const file = form.elements[0].files[0];
  if (!file) return;
  button.disabled = true;
  try {
    const payload = JSON.parse(await file.text());
    const result = await api("/api/translations/import", { method: "POST", body: JSON.stringify(payload) });
    resultBox.innerHTML = `<div class="invite-result"><small>${t("Import des traductions terminé", "Translation import complete")}</small><p>${result.imported} ${t("traductions importées", "translations imported")}; ${result.empty} ${t("vides", "empty")}; ${result.stale} ${t("obsolètes refusées", "stale rejected")}; ${result.invalid} ${t("invalides", "invalid")}.</p></div>`;
    await Promise.all([loadAreas(), loadBeds(), loadEvents(), loadActivities(), loadFeed(), loadTasks()]);
    renderApp();
    showToast(t("Les traductions ont été importées.", "Translations were imported."));
  } catch (error) {
    resultBox.innerHTML = `<div class="form-error">${escapeHtml(error.message)}</div>`;
  } finally {
    button.disabled = false;
  }
}

async function importData(event) {
  event.preventDefault();
  const file = document.querySelector("#import-file").files[0];
  const resultBox = document.querySelector("#import-result");
  if (!file) return;
  const button = event.currentTarget.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    if (/\.xlsx$/i.test(file.name)) throw new Error("Exportez le fichier Excel en CSV avant import.");
    const rows = parseDelimited(await file.text());
    const result = await api("/api/import", { method: "POST", body: JSON.stringify({ rows }) });
    if (result.errors?.length) {
      resultBox.innerHTML = `<div class="form-error"><strong>Import annulé.</strong>${result.errors.slice(0, 8).map((entry) => `<p>Ligne ${entry.row}: ${escapeHtml(entry.message)}</p>`).join("")}</div>`;
    } else {
      await Promise.all([loadAreas(), loadBeds(), loadEvents(), loadMembers()]);
      resultBox.innerHTML = `<div class="invite-result"><small>Import terminé</small><p>${result.imported.areas} lieux, ${result.imported.beds} planches, ${result.imported.events} événements, ${result.imported.members} membres.</p></div>`;
      renderApp();
      showToast("Données importées.");
    }
  } catch (error) {
    resultBox.innerHTML = `<div class="form-error">${escapeHtml(error.message)}</div>`;
  } finally {
    button.disabled = false;
  }
}

async function createResetLink(memberId) {
  const resultBox = document.querySelector("#reset-result");
  try {
    const result = await api(`/api/members/${memberId}/reset-link`, { method: "POST", body: "{}" });
    resultBox.innerHTML = `<div class="invite-result"><small>Lien de récupération valable 24 heures</small><input value="${escapeHtml(result.resetUrl)}" readonly><button type="button" class="button primary" id="copy-reset">Copier le lien</button></div>`;
    document.querySelector("#copy-reset").addEventListener("click", async () => {
      await navigator.clipboard.writeText(result.resetUrl);
      showToast("Lien de récupération copié.");
    });
  } catch (error) {
    showToast(error.message);
  }
}

async function changeMemberRole(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const memberId = Number(form.dataset.memberRoleForm);
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const role = new FormData(form).get("role");
    await api(`/api/members/${memberId}/role`, { method: "PATCH", body: JSON.stringify({ role }) });
    await loadMembers();
    renderApp();
    showToast(t("Type de membre enregistré.", "Member type saved.", "Ledentype opgeslagen."));
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

async function logout() {
  try { await api("/api/auth/logout", { method: "POST", body: "{}" }); } catch { /* The local session is cleared either way. */ }
  state.member = null;
  state.csrfToken = null;
  state.beds = [];
  state.areas = [];
  state.events = [];
  state.activities = [];
  state.feed = [];
  state.feedUnread = 0;
  state.notificationPublicKey = "";
  state.notificationPreferences = {
    configured: false,
    enabled: false,
    frequency: "daily",
    deliveryTime: "18:00",
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Brussels",
    categories: { feedPosts: true, feedReplies: true },
  };
  state.tasks = [];
  state.taskPages = { assigned: 0, urgent: 0, available: 0 };
  if ("caches" in window) {
    for (const key of await caches.keys()) await caches.delete(key);
  }
  renderLogin();
}

async function boot() {
  await Promise.all([loadBranding().catch(() => {}), loadPublicSiteSummary().catch(() => {})]);
  const params = new URLSearchParams(location.search);
  const publicEventId = Number(params.get("publicEvent") || (location.pathname === "/public" ? params.get("event") : ""));
  if (publicEventId) return renderPublicEvent(publicEventId);
  if (location.pathname === "/public") return renderPublicSite();
  const invitation = params.get("invite");
  if (invitation) return renderInvite(invitation);
  const reset = params.get("reset");
  if (reset) return renderReset(reset);
  try {
    const result = await api("/api/me");
    state.member = result.member;
    state.csrfToken = result.csrfToken;
    state.setupRequired = result.setupRequired;
    state.parcName = result.parcName;
    if (result.branding) state.branding = { ...state.branding, ...result.branding };
    if (state.setupRequired) return renderSetup();
    await Promise.all([loadAreas(), loadBeds(), loadEvents(), loadActivities(), loadFeed(), loadNotificationPreferences(), loadTasks(), loadMembers(), loadPublicSiteSettings(), loadSystemInfo()]);
    renderApp();
    const eventId = Number(params.get("event"));
    if (eventId) openEvent(eventId);
  } catch {
    if (!state.member) renderLogin();
  }
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("/sw.js").catch(() => {});
}

boot();
