# 🎵 Music Video Merger

Application Electron.js pour fusionner plusieurs musiques et adapter une vidéo à leur durée totale.

## 📋 Fonctionnalités

- **Fusion de musiques** : Combinez plusieurs fichiers audio en un seul
- **Détection de doublons** : Vérification automatique des hash MD5 pour éviter les fichiers identiques
- **Durée personnalisée** : Définissez la durée exacte de votre vidéo finale
- **Recyclage intelligent** : Les musiques sont recyclées et randomisées si nécessaire
- **Anti-répétition** : Évite de jouer la même musique deux fois de suite
- **Adaptation vidéo** : Répète automatiquement une vidéo pour correspondre à la durée cible
- **Fondu au noir** : Ajoute un effet de fondu au noir configurable à la fin de la vidéo
- **Mix audio avancé** : Conserve et calibre l'audio de la vidéo original + musique fusionnée
- **Interface moderne** : Interface utilisateur intuitive avec progression en temps réel
- **Formats supportés** :
  - Audio : MP3, WAV, AAC, FLAC, M4A, OGG
  - Vidéo : MP4, AVI, MKV, MOV, WMV, FLV

## 🚀 Installation

1. Clonez le projet
2. Installez les dépendances :
```bash
npm install
```

## 📖 Utilisation

### Mode développement
```bash
npm run dev
```

### Mode production
```bash
npm start
```

### Création d'un exécutable
```bash
npm run build
```

## 🛠️ Comment ça marche

1. **Sélectionnez vos musiques** : Choisissez plusieurs fichiers audio
   - ✅ **Détection automatique des doublons** : Les fichiers identiques (même hash MD5) sont automatiquement exclus
   - 📊 **Statistiques en temps réel** : Visualisez les fichiers uniques et les doublons détectés
2. **Sélectionnez votre vidéo** : Choisissez un fichier vidéo
3. **Configurez les options** :
   - **Durée personnalisée** : Activez pour définir une durée précise (1-120 minutes)
   - **Fondu au noir** : Activez/désactivez et ajustez la durée (1-10 secondes)
   - **Audio de la vidéo** : Conservez et calibrez le volume (0-100%)
   - **Volume musique** : Ajustez le volume des musiques fusionnées (0-100%)
4. **Configurez la sortie** : Définissez où sauvegarder le résultat
5. **Lancez le traitement** : L'application va :
   - **Si durée personnalisée** : Créer une séquence randomisée des musiques
   - **Éviter les répétitions** : Mélanger l'ordre pour éviter 2 musiques identiques consécutives
   - **Recycler si nécessaire** : Répéter les musiques jusqu'à atteindre la durée cible
   - Calculer combien de fois répéter la vidéo
   - Appliquer le fondu au noir à la fin
   - Mixer l'audio de la vidéo avec la musique
   - Créer la vidéo finale optimisée

## 🎯 Exemple d'utilisation

**Exemple 1 : Durée basée sur les musiques (mode classique)**
Si vous avez :
- 5 fichiers musicaux sélectionnés (dont 2 doublons)
- 3 musiques uniques de 3 minutes chacune (total : 9 minutes)
- 1 vidéo de 2 minutes
- Configuration : Durée personnalisée DÉSACTIVÉE

Le programme va :
- ✅ **Détecter les doublons** : Identifier et exclure automatiquement les 2 fichiers identiques
- ✅ **Fusionner les musiques uniques** → 9 minutes d'audio final
- ✅ **Créer une vidéo finale** de 9 minutes

**Exemple 2 : Durée personnalisée avec recyclage (nouveau)**
Si vous avez :
- 2 musiques de 3 minutes chacune (total : 6 minutes)
- 1 vidéo de 2 minutes  
- Configuration : Durée personnalisée = 15 minutes

Le programme va :
- 🔀 **Créer une séquence randomisée** : Musique1 → Musique2 → Musique1 → Musique2 → Musique1 (15 min)
- 🚫 **Éviter les répétitions directes** : Jamais la même musique deux fois de suite
- ✅ **Créer une vidéo finale** de 15 minutes exactement

### 🔍 Avantages de la détection de doublons

- **Évite la duplication** : Plus de musiques répétées par erreur
- **Optimise la durée** : Calcul précis basé sur les fichiers uniques
- **Affichage transparent** : Liste des doublons détectés avec leur hash MD5
- **Performance améliorée** : Traitement plus rapide sans fichiers redondants

## ⚙️ Technologies utilisées

- **Electron.js** : Framework pour applications desktop
- **FFmpeg** : Traitement audio/vidéo
- **Node.js** : Runtime JavaScript
- **HTML/CSS/JS** : Interface utilisateur

## 📦 Structure du projet

```
src/
├── main.js        # Processus principal Electron
├── preload.js     # Script de sécurité
├── index.html     # Interface utilisateur
├── styles.css     # Styles CSS
└── renderer.js    # Logic côté client
```

## 🔧 Configuration système requise

- **Windows** : Windows 10 ou plus récent
- **macOS** : macOS 10.14 ou plus récent  
- **Linux** : Ubuntu 18.04 ou équivalent
- **RAM** : Minimum 4 GB recommandé
- **Espace disque** : 500 MB pour l'application + espace pour les fichiers temporaires

## 🐛 Dépannage

### FFmpeg non trouvé
L'application inclut FFmpeg automatiquement. Si vous rencontrez des problèmes, vérifiez que :
- Vous avez installé toutes les dépendances avec `npm install`
- Votre antivirus ne bloque pas FFmpeg

### Fichiers non supportés
Vérifiez que vos fichiers sont dans les formats supportés listés ci-dessus.

### Problèmes de performance
- Fermez les autres applications pour libérer de la mémoire
- Utilisez des fichiers de taille raisonnable
- Vérifiez l'espace disque disponible

## 🤝 Contribution

Les contributions sont les bienvenues ! N'hésitez pas à :
- Signaler des bugs
- Proposer des améliorations
- Soumettre des pull requests

## 📄 Licence

Ce projet est sous licence MIT. Voir le fichier `LICENSE` pour plus de détails.