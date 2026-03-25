// Variables globales
let selectedAudioFiles = [];
let selectedVideoFiles = [];
let totalAudioDuration = 0;
let totalVideoDuration = 0;
let outputPath = null;

// Options de configuration
let config = {
    encodingSpeed: 'ultrafast',  // NOUVELLE OPTION: vitesse d'encodage
    enableFadeOut: true,
    fadeOutDuration: 3,
    keepVideoAudio: true,
    videoVolume: 20,
    musicVolume: 80,
    customDuration: false,
    targetDurationHours: 0,
    targetDurationMinutes: 10,
    targetDurationSeconds: 0
};

// Éléments DOM
const selectAudioBtn = document.getElementById('selectAudioBtn');
const renameAudioBtn = document.getElementById('renameAudioBtn');
const audioBaseName = document.getElementById('audioBaseName');
const selectVideoBtn = document.getElementById('selectVideoBtn');
const toggleTimelineBtn = document.getElementById('toggleTimelineBtn');
const expandTimelineBtn = document.getElementById('expandTimelineBtn');
const selectOutputBtn = document.getElementById('selectOutputBtn');
const openOutputFolderBtn = document.getElementById('openOutputFolderBtn');
const startProcessBtn = document.getElementById('startProcessBtn');
const audioList = document.getElementById('audioList');
const audioInfo = document.getElementById('audioInfo');
const videoList = document.getElementById('videoList');
const videoInfo = document.getElementById('videoInfo');
const outputPathInput = document.getElementById('outputPath');
const durationInfo = document.getElementById('durationInfo');
const videoTimelineSection = document.getElementById('videoTimelineSection');
const progressContainer = document.getElementById('progressContainer');
const resultContainer = document.getElementById('resultContainer');
const currentStep = document.getElementById('currentStep');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');
const timeInfo = document.getElementById('timeInfo');

// Éléments de configuration
const encodingSpeed = document.getElementById('encodingSpeed');
const enableFadeOut = document.getElementById('enableFadeOut');
const fadeOutDuration = document.getElementById('fadeOutDuration');
const fadeOutValue = document.getElementById('fadeOutValue');
const fadeOutDurationRow = document.getElementById('fadeOutDurationRow');
const keepVideoAudio = document.getElementById('keepVideoAudio');
const videoVolume = document.getElementById('videoVolume');
const videoVolumeValue = document.getElementById('videoVolumeValue');
const videoVolumeRow = document.getElementById('videoVolumeRow');
const musicVolume = document.getElementById('musicVolume');
const musicVolumeValue = document.getElementById('musicVolumeValue');

// Nouveaux éléments pour la durée personnalisée
const customDuration = document.getElementById('customDuration');
const customDurationRow = document.getElementById('customDurationRow');
const targetDurationHours = document.getElementById('targetDurationHours');
const targetDurationMinutes = document.getElementById('targetDurationMinutes');
const targetDurationSeconds = document.getElementById('targetDurationSeconds');
const durationPreview = document.getElementById('durationPreview');

// Initialisation
document.addEventListener('DOMContentLoaded', async () => {
    initializeEventListeners();
    await checkAutoIncrementOutputPath();
});

async function checkAutoIncrementOutputPath() {
    try {
        const lastDir = await window.electronAPI.getLastOutputDir();
        if (lastDir) {
            const result = await window.electronAPI.getNextVideoPath(lastDir, "merged_video");
            if (result) {
                outputPath = result.filePath;
                outputPathInput.value = result.filePath;
                checkReadyToProcess();
            }
        }
    } catch (error) {
        console.error('Erreur lors du check automatique de l\'incrémentation:', error);
    }
}

function initializeEventListeners() {
    selectAudioBtn.addEventListener('click', selectAudioFiles);
    renameAudioBtn.addEventListener('click', renameAllAudioFiles);
    selectVideoBtn.addEventListener('click', selectVideoFile);
    selectOutputBtn.addEventListener('click', selectOutputPath);
    openOutputFolderBtn.addEventListener('click', () => {
        window.electronAPI.openOutputFolder(outputPath);
    });

    toggleTimelineBtn.addEventListener('click', () => {
        videoTimelineSection.classList.toggle('collapsed');
    });

    expandTimelineBtn.addEventListener('click', () => {
        videoTimelineSection.classList.toggle('timeline-fullscreen');
        const isFullscreen = videoTimelineSection.classList.contains('timeline-fullscreen');
        expandTimelineBtn.textContent = isFullscreen ? '💾 Réduire' : '↔️ Focale';
    });
    startProcessBtn.addEventListener('click', startProcessing);
    
    // Événements de configuration
    enableFadeOut.addEventListener('change', updateFadeOutVisibility);
    fadeOutDuration.addEventListener('input', updateFadeOutValue);
    keepVideoAudio.addEventListener('change', updateVideoAudioVisibility);
    videoVolume.addEventListener('input', updateVideoVolumeValue);
    musicVolume.addEventListener('input', updateMusicVolumeValue);
    
    // Nouveaux événements pour la durée personnalisée
    customDuration.addEventListener('change', updateCustomDurationVisibility);
    targetDurationHours.addEventListener('input', updateDurationPreview);
    targetDurationMinutes.addEventListener('input', updateDurationPreview);
    targetDurationSeconds.addEventListener('input', updateDurationPreview);
    
    // Initialiser les valeurs
    updateFadeOutVisibility();
    updateVideoAudioVisibility();
    updateCustomDurationVisibility();
    updateFadeOutValue();
    updateVideoVolumeValue();
    updateMusicVolumeValue();
    updateDurationPreview();
    
    // Écouter les événements de progression
    window.electronAPI.onMergeProgress((event, data) => {
        updateProgress(data);
    });
}

async function selectAudioFiles() {
    try {
        const filePaths = await window.electronAPI.selectAudioFiles();
        if (filePaths && filePaths.length > 0) {
            await processAudioFilesWithDuplicateCheck(filePaths);
            checkReadyToProcess();
        }
    } catch (error) {
        console.error('Erreur lors de la sélection des fichiers audio:', error);
        showError('Erreur lors de la sélection des fichiers audio');
    }
}

async function processAudioFilesWithDuplicateCheck(filePaths) {
    // Afficher le message de chargement
    audioList.innerHTML = '<div class="loading">⏳ Analyse des fichiers et vérification des doublons...</div>';
    
    try {
        const result = await window.electronAPI.processAudioFilesWithHash(filePaths);
        
        // Randomiser l'ordre des fichiers traités
        const shuffledFiles = shuffleArray(result.processedFiles);
        
        // Stocker les fichiers avec leurs durées (dans l'ordre randomisé)
        selectedAudioFiles = shuffledFiles.map(file => ({
            filePath: file.filePath,
            fileName: file.fileName,
            duration: file.duration,
            hash: file.hash
        }));
        totalAudioDuration = shuffledFiles.reduce((sum, file) => sum + file.duration, 0);
        
        // Afficher les résultats (avec l'ordre randomisé)
        displayProcessedAudioFiles({ ...result, processedFiles: shuffledFiles });
        
        // Afficher les statistiques et doublons si nécessaire
        displayAudioAnalysis({ ...result, processedFiles: shuffledFiles });
        
        // Vérifier si on peut maintenant commencer le traitement
        checkReadyToProcess();
        
    } catch (error) {
        console.error('Erreur lors du traitement des fichiers:', error);
        audioList.innerHTML = '<div class="error">❌ Erreur lors de l\'analyse des fichiers</div>';
    }
}

// Correction: prompt() n'est pas supporté dans Electron avec contextIsolation
function renameAllAudioFiles() {
    console.log('Renaming all audio files. Count:', selectedAudioFiles.length);
    if (selectedAudioFiles.length === 0) {
        alert("Veuillez d'abord sélectionner des fichiers audio.");
        return;
    }
    
    // On récupère le nom de base depuis l'input HTML ajouté
    const baseName = audioBaseName.value.trim();
    const finalBaseName = baseName === "" ? "AUDIO" : baseName;
    const uniqueId = Math.random().toString(36).substring(2, 8).toUpperCase();

    selectedAudioFiles = selectedAudioFiles.map((file, index) => {
        const extension = file.fileName.includes('.') ? file.fileName.split('.').pop() : 'mp3';
        const newFileName = `${finalBaseName}_${uniqueId}_${(index + 1).toString().padStart(3, '0')}.${extension}`;
        return {
            ...file,
            fileName: newFileName
        };
    });

    // Rafraîchir l'affichage
    displayProcessedAudioFiles({ processedFiles: selectedAudioFiles });
    
    console.log('Renaming complete. New ID:', uniqueId);
    alert(`Tous les fichiers (${selectedAudioFiles.length}) ont été renommés avec le préfixe "${finalBaseName}" et l'ID : ${uniqueId}`);
}

function shuffleArray(array) {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

function displayProcessedAudioFiles(result) {
    audioList.innerHTML = '';
    
    result.processedFiles.forEach((file, index) => {
        const fileItem = document.createElement('div');
        fileItem.className = 'file-item';
        
        const durationText = formatDuration(file.duration);
        const hashShort = file.hash.substring(0, 8);
        
        fileItem.innerHTML = `
            <div class="file-info">
                <span class="file-name">🎵 ${index + 1}. ${file.fileName}</span>
                <span class="file-details">
                    <span class="file-duration">${durationText}</span>
                    <span class="file-hash" title="Hash: ${file.hash}">#{${hashShort}}</span>
                </span>
            </div>
        `;
        
        audioList.appendChild(fileItem);
    });
}

function displayAudioAnalysis(result) {
    let analysisHtml = `
        <h4>📊 Analyse des fichiers</h4>
        <div class="analysis-stats">
            <p><strong>Fichiers sélectionnés:</strong> ${result.totalFiles}</p>
            <p><strong>Fichiers uniques:</strong> ${result.uniqueFiles}</p>
            <p><strong>Durée totale:</strong> ${formatDuration(totalAudioDuration)}</p>
            <p class="randomized-notice">🔀 <em>Ordre randomisé automatiquement</em></p>
    `;
    
    if (result.duplicateCount > 0) {
        analysisHtml += `
            <p class="duplicate-warning"><strong>⚠️ Doublons détectés:</strong> ${result.duplicateCount}</p>
            <div class="duplicates-list">
                <h5>Fichiers doublons exclus:</h5>
        `;
        
        result.duplicates.forEach(duplicate => {
            const hashShort = duplicate.hash.substring(0, 8);
            analysisHtml += `
                <div class="duplicate-item">
                    <span class="duplicate-name">🔄 ${duplicate.fileName}</span>
                    <span class="duplicate-hash" title="Hash: ${duplicate.hash}">#{${hashShort}}</span>
                </div>
            `;
        });
        
        analysisHtml += '</div>';
    } else {
        analysisHtml += '<p class="no-duplicates">✅ Aucun doublon détecté</p>';
    }
    
    analysisHtml += '</div>';
    audioInfo.innerHTML = analysisHtml;
    
    updateDurationInfo();
}

async function selectVideoFile() {
    try {
        const filePaths = await window.electronAPI.selectVideoFile();
        if (filePaths && filePaths.length > 0) {
            // Ajouter les nouvelles vidéos en évitant les doublons par chemin
            const newFiles = filePaths.filter(filePath => !selectedVideoFiles.some(f => f.filePath === filePath));
            
            if (newFiles.length > 0) {
                videoList.innerHTML = '⏳ Analyse des vidéos...';
                
                // Analyse en parallèle pour plus de rapidité (comme pour l'audio)
                const videoData = await Promise.all(newFiles.map(async (path) => {
                    const duration = await window.electronAPI.getVideoDuration(path);
                    let thumbnail = null;
                    try {
                        thumbnail = await window.electronAPI.generateVideoThumbnail(path);
                    } catch (e) {
                        console.error('Erreur thumbnail:', e);
                    }
                    return {
                        filePath: path,
                        fileName: path.split(/[\\/]/).pop(),
                        duration: duration,
                        thumbnail: thumbnail
                    };
                }));
                
                selectedVideoFiles = [...selectedVideoFiles, ...videoData];
                renderVideoList();
                checkReadyToProcess();
            }
        }
    } catch (error) {
        console.error('Erreur lors de la sélection des fichiers vidéo:', error);
        showError('Erreur lors de la sélection des fichiers vidéo');
    }
}

function removeVideoFile(index) {
    selectedVideoFiles.splice(index, 1);
    renderVideoList();
    checkReadyToProcess();
}

function duplicateVideoFile(index) {
    const itemToDuplicate = selectedVideoFiles[index];
    // Insérer une copie juste après l'élément actuel
    selectedVideoFiles.splice(index + 1, 0, { ...itemToDuplicate });
    renderVideoList();
    checkReadyToProcess();
}

let dragSrcEl = null;

function handleDragStart(e) {
    this.classList.add('dragging');
    dragSrcEl = this;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', this.dataset.index);
}

function handleDragOver(e) {
    if (e.preventDefault) {
        e.preventDefault(); // Nécessaire pour autoriser le drop
    }
    e.dataTransfer.dropEffect = 'move';
    return false;
}

function handleDragEnter(e) {
    this.classList.add('drag-over');
}

function handleDragLeave(e) {
    this.classList.remove('drag-over');
}

function handleDrop(e) {
    if (e.stopPropagation) {
        e.stopPropagation(); // Arrête la redirection du navigateur
    }

    const srcIndex = parseInt(dragSrcEl.dataset.index);
    const destIndex = parseInt(this.dataset.index);

    if (srcIndex !== destIndex) {
        // Réorganiser le tableau
        const draggedItem = selectedVideoFiles[srcIndex];
        selectedVideoFiles.splice(srcIndex, 1);
        selectedVideoFiles.splice(destIndex, 0, draggedItem);
        
        renderVideoList();
        checkReadyToProcess();
    }
    return false;
}

function handleDragEnd(e) {
    this.classList.remove('dragging');
    const items = document.querySelectorAll('.file-item');
    items.forEach(function (item) {
        item.classList.remove('drag-over');
    });
}

// Fonction pour générer une couleur HSL déterministe basée sur une chaîne (le chemin du fichier)
function getColorForPath(path) {
    if (!path) return 'rgba(138, 43, 226, 0.3)';
    let hash = 0;
    for (let i = 0; i < path.length; i++) {
        hash = path.charCodeAt(i) + ((hash << 5) - hash);
    }
    // On utilise une teinte entre 0 et 360, une saturation moyenne et une luminosité basse pour le fond
    const h = Math.abs(hash % 360);
    return `hsla(${h}, 60%, 25%, 0.6)`;
}

function renderVideoList() {
    videoList.innerHTML = '';
    totalVideoDuration = 0;
    
    selectedVideoFiles.forEach((file, index) => {
        totalVideoDuration += file.duration;
        
        const div = document.createElement('div');
        div.className = 'timeline-item-fixed';
        div.draggable = true;
        div.dataset.index = index;
        
        // Appliquer une couleur de bordure et de fond basée sur le chemin du fichier
        const itemColor = getColorForPath(file.filePath);
        div.style.backgroundColor = itemColor;
        div.style.borderColor = itemColor.replace('0.6)', '0.9)'); // Bordure plus opaque

        const thumbHtml = file.thumbnail 
            ? `<img src="${file.thumbnail}" class="thumbnail-img" />`
            : `<div class="thumbnail-placeholder">🎬 Pas d'aperçu</div>`;
            
        div.innerHTML = `
            <div class="drag-handle">☰</div>
            <div class="thumbnail-container">${thumbHtml}</div>
            <div class="file-name" title="${file.filePath}">${file.fileName}</div>
            <div class="file-meta">
                <span style="font-size:0.75rem; color:#888;">${formatDuration(file.duration)}</span>
                <div style="display:flex; gap:4px;">
                    <button class="btn-duplicate-tiny" title="Dupliquer">📑</button>
                    <button class="btn-remove-tiny" title="Supprimer">❌</button>
                </div>
            </div>
        `;
        
        // Ajout des événements Drag & Drop
        div.addEventListener('dragstart', handleDragStart, false);
        div.addEventListener('dragenter', handleDragEnter, false);
        div.addEventListener('dragover', handleDragOver, false);
        div.addEventListener('dragleave', handleDragLeave, false);
        div.addEventListener('drop', handleDrop, false);
        div.addEventListener('dragend', handleDragEnd, false);
        
        // Bouton supprimer
        div.querySelector('.btn-remove-tiny').addEventListener('click', (e) => {
            e.stopPropagation();
            removeVideoFile(index);
        });

        // Bouton dupliquer
        div.querySelector('.btn-duplicate-tiny').addEventListener('click', (e) => {
            e.stopPropagation();
            duplicateVideoFile(index);
        });
        
        videoList.appendChild(div);
    });
    
    if (selectedVideoFiles.length === 0) {
        videoInfo.innerHTML = '<p class="empty-list">Aucune vidéo sélectionnée</p>';
    } else {
        videoInfo.innerHTML = `
            <div class="info-panel-horizontal">
                <span>🎬 ${selectedVideoFiles.length} vidéos</span>
                <span>⏱️ Total: ${formatDuration(totalVideoDuration)}</span>
                <span style="opacity:0.6;">(Glissez pour réorganiser)</span>
            </div>
        `;
    }
    
    updateDurationInfo();
}

async function selectOutputPath() {
    try {
        // On propose le nom actuel s'il existe déjà
        const currentName = outputPath ? outputPath.split(/[\\/]/).pop() : 'merged_video.mp4';
        const filePath = await window.electronAPI.selectOutputPath(currentName);
        if (filePath) {
            outputPath = filePath;
            outputPathInput.value = filePath;
            checkReadyToProcess();
        }
    } catch (error) {
        console.error('Erreur lors de la sélection du chemin de sortie:', error);
    }
}

function updateDurationInfo() {
    if (totalAudioDuration > 0 && selectedVideoFiles.length > 0) {
        const targetDuration = config.customDuration 
            ? (config.targetDurationHours * 3600 + config.targetDurationMinutes * 60 + config.targetDurationSeconds)
            : totalAudioDuration;
            
        const repeatCount = Math.ceil(targetDuration / totalVideoDuration);
        
        let durationHtml = `
            <h4>⚙️ Configuration de traitement</h4>
            <p><strong>Durée audio disponible:</strong> ${formatDuration(totalAudioDuration)}</p>
            <p><strong>Durée base vidéo:</strong> ${formatDuration(totalVideoDuration)}</p>
        `;
        
        if (config.customDuration) {
            durationHtml += `<p><strong>Durée cible:</strong> ${formatDuration(targetDuration)}</p>`;
            
            if (targetDuration > totalAudioDuration) {
                const musicSequence = generateMusicSequence(targetDuration);
                durationHtml += `
                    <div class="music-sequence">
                        <h5>🔀 Séquence de musiques (avec recyclage et randomisation):</h5>
                        <div class="sequence-list">
                            ${musicSequence.map((item, index) => 
                                `<span class="sequence-item">${index + 1}. ${item.fileName} (${formatDuration(item.duration)})</span>`
                            ).join('')}
                        </div>
                        <p><strong>Cycles nécessaires:</strong> ${Math.ceil(targetDuration / totalAudioDuration)}</p>
                    </div>
                `;
            }
        } else {
            durationHtml += `<p><strong>Durée finale:</strong> ${formatDuration(totalAudioDuration)} (basée sur les musiques)</p>`;
        }
        
        durationHtml += `
            <p><strong>Répétitions vidéo nécessaires:</strong> ${repeatCount}</p>
            ${config.enableFadeOut ? `<p><strong>Fondu au noir:</strong> ${config.fadeOutDuration}s à la fin</p>` : ''}
            ${config.keepVideoAudio ? `<p><strong>Mix audio:</strong> Vidéo ${config.videoVolume}% + Musique ${config.musicVolume}%</p>` : '<p><strong>Audio:</strong> Musique uniquement</p>'}
        `;
        
        durationInfo.innerHTML = durationHtml;
        durationInfo.classList.remove('hidden');
    }
}

function generateMusicSequence(targetDuration) {
    if (!selectedAudioFiles.length) return [];
    
    const sequence = [];
    let currentDuration = 0;
    let availableFiles = [...selectedAudioFiles];
    
    // Utiliser directement les fichiers avec leurs vraies durées
    const musicFiles = [...selectedAudioFiles];
    
    while (currentDuration < targetDuration) {
        // Si on a utilisé toutes les musiques, mélanger à nouveau
        if (availableFiles.length === 0) {
            availableFiles = [...musicFiles];
            // Mélanger l'ordre pour éviter la répétition
            shuffleArray(availableFiles);
        }
        
        // Prendre le prochain fichier
        const nextFile = availableFiles.shift();
        sequence.push(nextFile);
        currentDuration += nextFile.duration;
        
        // Éviter la répétition directe : si c'est le même que le précédent, essayer de prendre un autre
        if (sequence.length > 1 && availableFiles.length > 0) {
            const lastFile = sequence[sequence.length - 2];
            if (nextFile.fileName === lastFile.fileName) {
                // Remettre dans les disponibles et prendre un autre si possible
                availableFiles.push(nextFile);
                sequence.pop();
                currentDuration -= nextFile.duration;
                
                // Prendre un fichier différent
                const differentFile = availableFiles.find(f => f.fileName !== lastFile.fileName);
                if (differentFile) {
                    const index = availableFiles.indexOf(differentFile);
                    availableFiles.splice(index, 1);
                    sequence.push(differentFile);
                    currentDuration += differentFile.duration;
                } else {
                    // Si pas d'autre choix, garder le même
                    sequence.push(nextFile);
                    currentDuration += nextFile.duration;
                    availableFiles.splice(availableFiles.indexOf(nextFile), 1);
                }
            }
        }
    }
    
    return sequence;
}

function checkReadyToProcess() {
    const ready = selectedAudioFiles.length > 0 && selectedVideoFiles.length > 0 && outputPath;
    
    // Activer/Désactiver le bouton de renommage
    if (renameAudioBtn) {
        renameAudioBtn.disabled = selectedAudioFiles.length === 0;
    }

    // Debug pour voir l'état
    console.log('Check ready to process:', {
        audioFiles: selectedAudioFiles.length,
        videoFiles: selectedVideoFiles.length,
        outputPath: !!outputPath,
        ready: ready
    });
    
    startProcessBtn.disabled = !ready;
}

async function startProcessing() {
    try {
        startProcessBtn.disabled = true;
        progressContainer.style.display = 'block';
        resultContainer.style.display = 'none';
        
        // Étape 1: Fusion des fichiers audio
        currentStep.textContent = 'Étape 1/2: Fusion des fichiers audio...';
        updateProgressUI(0, 'Démarrage de la fusion audio...');
        
        const tempAudioPath = outputPath.replace('.mp4', '_temp_audio.mp3');
        const audioFilePaths = selectedAudioFiles.map(file => file.filePath);
        await window.electronAPI.mergeAudioFiles(audioFilePaths, tempAudioPath);
        
        // Étape 2: Traitement final avec la vidéo
        currentStep.textContent = 'Étape 2/2: Traitement de la vidéo finale...';
        updateProgressUI(0, 'Démarrage du traitement vidéo...');
        
        const finalDuration = config.customDuration 
            ? (config.targetDurationHours * 3600 + config.targetDurationMinutes * 60 + config.targetDurationSeconds)
            : totalAudioDuration;
        
        const videoFilePaths = selectedVideoFiles.map(file => file.filePath);
        
        await window.electronAPI.processFinalVideo(
            videoFilePaths,
            tempAudioPath,
            outputPath,
            finalDuration,
            config,
            audioFilePaths // Passer les chemins pour le recyclage
        );
        
        // Nettoyage du fichier temporaire
        // Note: Dans un vrai projet, il faudrait implémenter la suppression du fichier temporaire
        
        // Succès
        progressContainer.style.display = 'none';
        resultContainer.style.display = 'block';
        startProcessBtn.disabled = false;
        
    } catch (error) {
        console.error('Erreur lors du traitement:', error);
        showError('Erreur lors du traitement: ' + error.message);
        progressContainer.style.display = 'none';
        startProcessBtn.disabled = false;
    }
}

function updateProgress(data) {
    // Limiter le pourcentage à 100% maximum
    const percent = Math.min(100, Math.max(0, Math.round(data.percent || 0)));
    const step = data.type === 'audio' ? '1/2: Fusion audio' : '2/2: Traitement vidéo';
    
    currentStep.textContent = `Étape ${step}`;
    updateProgressUI(percent, `Progression: ${percent}% - ${data.timemark || ''}`);
}

function updateProgressUI(percent, message) {
    progressFill.style.width = `${percent}%`;
    progressText.textContent = `${percent}%`;
    if (timeInfo) {
        timeInfo.textContent = message;
    }
}

function formatDuration(seconds) {
    // Vérifier si seconds est valide
    if (isNaN(seconds) || seconds === null || seconds === undefined) {
        return '0m 0s';
    }
    
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    
    if (hours > 0) {
        return `${hours}h ${minutes}m ${secs}s`;
    } else {
        return `${minutes}m ${secs}s`;
    }
}

function updateConfig() {
    config.encodingSpeed = encodingSpeed.value;  // NOUVELLE OPTION
    config.enableFadeOut = enableFadeOut.checked;
    config.fadeOutDuration = parseFloat(fadeOutDuration.value);
    config.keepVideoAudio = keepVideoAudio.checked;
    config.videoVolume = parseInt(videoVolume.value);
    config.musicVolume = parseInt(musicVolume.value);
    config.customDuration = customDuration.checked;
    config.targetDurationHours = parseInt(targetDurationHours.value) || 0;
    config.targetDurationMinutes = parseInt(targetDurationMinutes.value) || 0;
    config.targetDurationSeconds = parseInt(targetDurationSeconds.value) || 0;
}

function updateCustomDurationVisibility() {
    updateConfig();
    customDurationRow.style.display = config.customDuration ? 'block' : 'none';
    updateDurationInfo();
}

function updateDurationPreview() {
    updateConfig();
    const totalSeconds = config.targetDurationHours * 3600 + config.targetDurationMinutes * 60 + config.targetDurationSeconds;
    if (durationPreview) {
        durationPreview.textContent = `Durée: ${formatDuration(totalSeconds)}`;
    }
    updateDurationInfo();
}

function updateFadeOutVisibility() {
    updateConfig();
    fadeOutDurationRow.style.display = config.enableFadeOut ? 'block' : 'none';
    updateDurationInfo();
}

function updateVideoAudioVisibility() {
    updateConfig();
    videoVolumeRow.style.display = config.keepVideoAudio ? 'block' : 'none';
    updateDurationInfo();
}

function updateFadeOutValue() {
    updateConfig();
    fadeOutValue.textContent = config.fadeOutDuration + 's';
    updateDurationInfo();
}

function updateVideoVolumeValue() {
    updateConfig();
    videoVolumeValue.textContent = config.videoVolume + '%';
    updateDurationInfo();
}

function updateMusicVolumeValue() {
    updateConfig();
    musicVolumeValue.textContent = config.musicVolume + '%';
    updateDurationInfo();
}

function showError(message) {
    // Créer une notification d'erreur
    const errorDiv = document.createElement('div');
    errorDiv.className = 'error-message';
    errorDiv.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: #fed7d7;
        color: #9b2c2c;
        padding: 15px;
        border-radius: 8px;
        border: 1px solid #feb2b2;
        max-width: 400px;
        z-index: 1000;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    `;
    errorDiv.innerHTML = `
        <div style="display: flex; align-items: center; gap: 10px;">
            <span>❌</span>
            <span>${message}</span>
        </div>
    `;
    
    document.body.appendChild(errorDiv);
    
    // Supprimer après 5 secondes
    setTimeout(() => {
        if (document.body.contains(errorDiv)) {
            document.body.removeChild(errorDiv);
        }
    }, 5000);
}