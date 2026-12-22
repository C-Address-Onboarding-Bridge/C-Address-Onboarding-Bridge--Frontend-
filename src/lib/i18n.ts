/**
- Localization system for C-Address Onboarding Bridge.
- Supports en, es, fr, pt with RTL-safe layout handling.
- #361
 */
import { useCallback, useSyncExternalStore } from 'react';

export type Locale = 'en' | 'es' | 'fr' | 'pt' | 'ar';

export const SUPPORTED_LOCALES: Locale[] = ['en', 'es', 'fr', 'pt', 'ar'];
export const DEFAULT_LOCALE: Locale = 'en';

export interface TranslationSet {
  common: {
    connect_wallet: string;
    disconnect: string;
    disconnectWalletLabel: string;
    disconnectWallet: string;
    loading: string;
    error: string;
    success: string;
    cancel: string;
    confirm: string;
    back: string;
    next: string;
    submit: string;
    help: string;
    search_help: string;
    no_results: string;
  };
  bridge: {
    title: string;
    source_network: string;
    destination_network: string;
    amount: string;
    transfer: string;
    insufficient_balance: string;
    subtitle: string;
    from_label: string;
    to_label: string;
    amount_label: string;
    amount_placeholder: string;
    max: string;
    maxLabel: string;
    available: string;
    estimated_fee: string;
    you_receive: string;
    review_transfer: string;
    confirm_transfer: string;
    connect_first: string;
    enter_amount: string;
    invalid_amount: string;
    amount_required: string;
    bridge_success: string;
    bridge_failed: string;
    wallet_required: string;
    network_required: string;
    loading_balance: string;
    refresh_balance: string;
    refreshBalanceLabel: string;
    back_to_home: string;
    review_title: string;
    review_subtitle: string;
    lock_options: string;
    lock_transfer: string;
    unlock_at: string;
    mainnet_prompt_title: string;
    mainnet_prompt_body: string;
    mainnet_continue: string;
    announcing_review: string;
    announcing_success: string;
    announcing_error: string;
  };
  landing: {
    title: string;
    subtitle: string;
    get_started: string;
    bridge_cta: string;
    onramp_cta: string;
    cex_cta: string;
  };
  notFound: {
    title: string;
    body: string;
    back_home: string;
  };
  error: {
    title: string;
    body: string;
    retry: string;
  };
  transaction: {
    title: string;
    status: string;
    hash: string;
    from: string;
    to: string;
    amount: string;
    network: string;
    timestamp: string;
    not_found: string;
    loading: string;
    view_explorer: string;
    receipt_title: string;
    confirmation_title: string;
    confirmation_body: string;
  };
  help: {
    title: string;
    search_label: string;
    search_placeholder: string;
    c_address_title: string;
    g_address_title: string;
    fee_title: string;
    bridge_title: string;
    onramp_title: string;
    cex_title: string;
    c_address_explanation: string;
    g_address_explanation: string;
    fee_explanation: string;
    bridge_explanation: string;
    onramp_explanation: string;
    cex_explanation: string;
    close: string;
    keyboard_hint: string;
  };
  onboarding: {
    welcome: string;
    connect_step: string;
    verify_step: string;
    complete: string;
    skip: string;
  };
  profile: {
    title: string;
    accountOverview: string;
    walletAddress: string;
    copyAddress: string;
    addressCopied: string;
    copyFailed: string;
    network: string;
    balance: string;
    assets: string;
    noAssets: string;
    transactionHistory: string;
    noTransactions: string;
    settings: string;
    language: string;
    notifications: string;
    security: string;
    editProfile: string;
    saveChanges: string;
    profileSaved: string;
    profileSaveFailed: string;
    loadFailed: string;
    retry: string;
    connectedSince: string;
    unknownNetwork: string;
  };
  errors: {
    wallet_not_found: string;
    connection_failed: string;
    network_mismatch: string;
    transaction_failed: string;
    invalid_address: string;
  };
  footer: {
    summary: string;
    protocol: string;
    resources: string;
    bridge: string;
    onramp: string;
    cex: string;
    docs: string;
    github: string;
    stellar: string;
    language: string;
    disclaimer: string;
    protocolName: string;
  };
  cex: {
    title: string;
    subtitle: string;
    openHelp: string;
    step1Title: string;
    minWithdrawal: string;
    step2Title: string;
    step2Hint: string;
    addressInputLabel: string;
    addressValid: string;
    addressError: string;
    copiedAnnouncement: string;
    copyFailedAnnouncement: string;
    step3Title: string;
    bridgeComingSoon: string;
    bridgeComingSoonBody: string;
    depositAddressLabel: string;
    copyAddress: string;
    copyFailed: string;
    openExchange: string;
    enterAddressPrompt: string;
    whyTitle: string;
    why1: string;
    why2: string;
    why3: string;
    needHelpTitle: string;
    needHelpBody: string;
    openHelpCentre: string;
    exchangeDetailsTitle: string;
    exchangeLabel: string;
    minWithdrawalLabel: string;
    feeLabel: string;
  };
  referral: {
    shareButton: string;
    shareTitle: string;
    shareText: string;
    shareFailedAnnouncement: string;
    sharedAnnouncement: string;
  };
}

export const translations: Record<Locale, TranslationSet> = {
  en: {
    common: {
      connect_wallet: 'Connect Wallet',
      disconnect: 'Disconnect',
      disconnectWalletLabel: 'Disconnect wallet',
      disconnectWallet: 'Disconnect Wallet',
      loading: 'Loading...',
      error: 'Error',
      success: 'Success',
      cancel: 'Cancel',
      confirm: 'Confirm',
      back: 'Back',
      next: 'Next',
      submit: 'Submit',
      help: 'Help',
      search_help: 'Search help...',
      no_results: 'No results found',
    },
    bridge: {
      title: 'Bridge Assets',
      source_network: 'Source Network',
      destination_network: 'Destination Network',
      amount: 'Amount',
      transfer: 'Transfer',
      insufficient_balance: 'Insufficient balance',
      subtitle: 'Move funds from a classic Stellar G-address to a Soroban C-address.',
      from_label: 'From',
      to_label: 'To',
      amount_label: 'Amount',
      amount_placeholder: '0.00',
      max: 'Max',
      maxLabel: 'Use maximum amount',
      available: 'Available',
      estimated_fee: 'Estimated fee',
      you_receive: 'You receive',
      review_transfer: 'Review Transfer',
      confirm_transfer: 'Confirm Transfer',
      connect_first: 'Connect your wallet to bridge assets.',
      enter_amount: 'Enter an amount to continue.',
      invalid_amount: 'Please enter a valid amount.',
      amount_required: 'Amount is required.',
      bridge_success: 'Transfer submitted successfully.',
      bridge_failed: 'Transfer failed. Please try again.',
      wallet_required: 'A connected wallet is required.',
      network_required: 'Please select a network.',
      loading_balance: 'Loading balance...',
      refresh_balance: 'Refresh balance',
      refreshBalanceLabel: 'Refresh balance',
      back_to_home: 'Back to home',
      review_title: 'Review your transfer',
      review_subtitle: 'Check the details below before confirming.',
      lock_options: 'Lock options',
      lock_transfer: 'Lock this transfer',
      unlock_at: 'Unlock at',
      mainnet_prompt_title: 'You are on Mainnet',
      mainnet_prompt_body: 'This transfer moves real funds. Continue only if you are sure.',
      mainnet_continue: 'Continue on Mainnet',
      announcing_review: 'Review step opened.',
      announcing_success: 'Transfer submitted successfully.',
      announcing_error: 'Transfer failed. Please try again.',
    },
    landing: {
      title: 'Onboard to your C-Address',
      subtitle: 'Bridge, buy or withdraw funds straight into your Soroban smart account.',
      get_started: 'Get started',
      bridge_cta: 'Bridge assets',
      onramp_cta: 'Buy with a card',
      cex_cta: 'Withdraw from an exchange',
    },
    notFound: {
      title: 'Page not found',
      body: 'The page you are looking for does not exist or has moved.',
      back_home: 'Back to home',
    },
    error: {
      title: 'Something went wrong',
      body: 'An unexpected error occurred. Please try again.',
      retry: 'Try again',
    },
    transaction: {
      title: 'Transaction details',
      status: 'Status',
      hash: 'Transaction hash',
      from: 'From',
      to: 'To',
      amount: 'Amount',
      network: 'Network',
      timestamp: 'Timestamp',
      not_found: 'Transaction not found',
      loading: 'Loading transaction...',
      view_explorer: 'View on explorer',
      receipt_title: 'Receipt',
      confirmation_title: 'Confirm transaction',
      confirmation_body: 'Review and confirm this transaction in your wallet.',
    },
    help: {
      title: 'Help Centre',
      search_label: 'Search help articles',
      search_placeholder: 'Search for help...',
      c_address_title: 'What is a C-address?',
      g_address_title: 'What is a G-address?',
      fee_title: 'How do fees work?',
      bridge_title: 'How does the G → C Bridge work?',
      onramp_title: 'How does the Fiat Onramp work?',
      cex_title: 'How do CEX withdrawals work?',
      c_address_explanation: 'A C-address is a Soroban smart account. It starts with C and is 56 characters long. Unlike a G-address, it is a smart contract that can hold assets and execute logic on the Soroban network.',
      g_address_explanation: 'A G-address is a classic Stellar account. It starts with G and is 56 characters long. It is the standard account type on Stellar and can fund C-addresses.',
      fee_explanation: 'Fees are paid in XLM to cover the transaction cost on the Stellar network. Soroban smart contract operations require a small fee to compensate network nodes.',
      bridge_explanation: 'The G → C Bridge lets you send funds from a classic Stellar G-address to a Soroban C-address. This is useful if you already have XLM or other assets on Stellar and want to use them in Soroban dApps.',
      onramp_explanation: 'The Fiat Onramp lets you buy crypto with a credit card and send it directly to your C-address. This is the easiest way to get started if you do not already have Stellar assets.',
      cex_explanation: 'CEX Withdrawal lets you withdraw funds directly from a centralized exchange to your C-address. This avoids the need to first withdraw to a G-address and then bridge.',
      close: 'Close',
      keyboard_hint: 'Use Tab to navigate, Enter to select, Escape to close',
    },
    onboarding: {
      welcome: 'Welcome to C-Address',
      connect_step: 'Connect your wallet to get started.',
      verify_step: 'Complete identity verification.',
      complete: 'Get Started',
      skip: 'Skip',
    },
    profile: {
      title: 'Profile',
      accountOverview: 'Account Overview',
      walletAddress: 'Wallet Address',
      copyAddress: 'Copy address',
      addressCopied: 'Address copied to clipboard',
      copyFailed: 'Could not copy address',
      network: 'Network',
      balance: 'Balance',
      assets: 'Assets',
      noAssets: 'No assets found',
      transactionHistory: 'Transaction History',
      noTransactions: 'No transactions yet',
      settings: 'Settings',
      language: 'Language',
      notifications: 'Notifications',
      security: 'Security',
      editProfile: 'Edit Profile',
      saveChanges: 'Save Changes',
      profileSaved: 'Profile saved',
      profileSaveFailed: 'Could not save profile',
      loadFailed: 'Could not load profile',
      retry: 'Retry',
      connectedSince: 'Connected since',
      unknownNetwork: 'Unknown network',
    },
    errors: {
      wallet_not_found: 'Please install a Stellar wallet to continue.',
      connection_failed: 'Could not connect to your wallet.',
      network_mismatch: 'Please switch to the correct network.',
      transaction_failed: 'Transaction failed. Please try again.',
      invalid_address: 'The address is not valid.',
    },
    footer: {
      summary: 'The onboarding layer for Soroban dApps. Fund any C-address directly from a CEX, fiat onramp, or existing G-address.',
      protocol: 'Protocol',
      resources: 'Resources',
      bridge: 'G → C Bridge',
      onramp: 'Fiat Onramp',
      cex: 'CEX Withdrawal',
      docs: 'Soroban Docs',
      github: 'GitHub',
      stellar: 'Stellar',
      language: 'Language',
      disclaimer: 'Built for the Stellar Soroban ecosystem. Not financial advice.',
      protocolName: 'C-Address Bridge Protocol',
    },
    cex: {
      title: 'CEX Withdrawal Routing',
      subtitle: 'Route your centralized exchange withdrawals directly to a Soroban C-address.',
      openHelp: 'Open help centre',
      step1Title: '1. Select Your Exchange',
      minWithdrawal: 'Min: {amount}',
      step2Title: '2. Enter Your C-Address',
      step2Hint: 'Your Soroban smart account address. C-addresses start with the letter C and are distinct from regular Stellar G-addresses.',
      addressInputLabel: 'Soroban C-address',
      addressValid: 'Valid C-address',
      addressError: 'Invalid C-address — must be a valid Soroban contract address (starts with C).',
      copiedAnnouncement: 'C-address copied to clipboard.',
      copyFailedAnnouncement: 'Copy failed. Check clipboard permissions and try again.',
      step3Title: '3. Withdrawal Details for {name}',
      bridgeComingSoon: 'Bridge deposit address not yet configured',
      bridgeComingSoonBody: 'This deployment hasn\'t set up a bridge deposit address yet. In the meantime, use the Bridge tab to convert a G-address payment to your C-address.',
      depositAddressLabel: 'Your C-Address (for reference)',
      copyAddress: 'Copy C-address',
      copyFailed: 'Copy failed',
      openExchange: 'Open {name} Withdrawal',
      enterAddressPrompt: 'Your C-address and the exchange withdrawal link appear here once the address is valid.',
      whyTitle: 'Why route to a C-address?',
      why1: 'Funds land directly in your Soroban smart account.',
      why2: 'No intermediate G-address to manage or secure.',
      why3: 'Works with any exchange that supports Stellar withdrawals.',
      needHelpTitle: 'Need help?',
      needHelpBody: 'Read the step-by-step guide to withdrawing from an exchange to a C-address.',
      openHelpCentre: 'Open help centre',
      exchangeDetailsTitle: 'Exchange Details',
      exchangeLabel: 'Exchange',
      minWithdrawalLabel: 'Min Withdrawal',
      feeLabel: 'Fee',
    },
    referral: {
      shareButton: 'Share',
      shareTitle: 'Join me on C-Address',
      shareText: 'Use my referral link to get started: {link}',
      shareFailedAnnouncement: 'Share failed. Link copied instead.',
      sharedAnnouncement: 'Referral link shared.',
    },
  },
  es: {
    common: {
      connect_wallet: 'Conectar Billetera',
      disconnect: 'Desconectar',
      disconnectWalletLabel: 'Desconectar billetera',
      disconnectWallet: 'Desconectar billetera',
      loading: 'Cargando...',
      error: 'Error',
      success: 'Éxito',
      cancel: 'Cancelar',
      confirm: 'Confirmar',
      back: 'Atrás',
      next: 'Siguiente',
      submit: 'Enviar',
      help: 'Ayuda',
      search_help: 'Buscar ayuda...',
      no_results: 'No se encontraron resultados',
    },
    bridge: {
      title: 'Transferir Activos',
      source_network: 'Red de Origen',
      destination_network: 'Red de Destino',
      amount: 'Cantidad',
      transfer: 'Transferir',
      insufficient_balance: 'Saldo insuficiente',
      subtitle: 'Mueve fondos desde una G-address clásica de Stellar a una C-address Soroban.',
      from_label: 'Desde',
      to_label: 'Hacia',
      amount_label: 'Cantidad',
      amount_placeholder: '0,00',
      max: 'Máx',
      maxLabel: 'Usar cantidad máxima',
      available: 'Disponible',
      estimated_fee: 'Tarifa estimada',
      you_receive: 'Recibirás',
      review_transfer: 'Revisar transferencia',
      confirm_transfer: 'Confirmar transferencia',
      connect_first: 'Conecta tu billetera para transferir activos.',
      enter_amount: 'Introduce una cantidad para continuar.',
      invalid_amount: 'Introduce una cantidad válida.',
      amount_required: 'La cantidad es obligatoria.',
      bridge_success: 'Transferencia enviada correctamente.',
      bridge_failed: 'La transferencia falló. Inténtalo de nuevo.',
      wallet_required: 'Se requiere una billetera conectada.',
      network_required: 'Selecciona una red.',
      loading_balance: 'Cargando saldo...',
      refresh_balance: 'Actualizar saldo',
      refreshBalanceLabel: 'Actualizar saldo',
      back_to_home: 'Volver al inicio',
    },
    help: {
      title: 'Centro de Ayuda',
      search_placeholder: 'Buscar ayuda...',
      c_address_explanation: 'Una C-address es una cuenta inteligente Soroban. Comienza con C y tiene 56 caracteres. A diferencia de una G-address, es un contrato inteligente que puede mantener activos y ejecutar lógica en la red Soroban.',
      g_address_explanation: 'Una G-address es una cuenta clásica de Stellar. Comienza con G y tiene 56 caracteres. Es el tipo de cuenta estándar en Stellar y puede financiar C-addresses.',
      fee_explanation: 'Las tarifas se pagan en XLM para cubrir el costo de la transacción en la red Stellar. Las operaciones de contratos inteligentes Soroban requieren una pequeña tarifa para compensar los nodos de la red.',
      bridge_explanation: 'El Puente G → C te permite enviar fondos desde una G-address clásica de Stellar a una C-address Soroban. Esto es útil si ya tienes XLM u otros activos en Stellar y quieres usarlos en dApps de Soroban.',
      onramp_explanation: 'El Onramp Fiat te permite comprar criptomonedas con una tarjeta de crédito y enviarlas directamente a tu C-address. Esta es la forma más fácil de empezar si no tienes activos de Stellar.',
      cex_explanation: 'El Retiro CEX te permite retirar fondos directamente desde un exchange centralizado a tu C-address. Esto evita la necesidad de retirar primero a una G-address y luego hacer un puente.',
      close: 'Cerrar',
      keyboard_hint: 'Usa Tab para navegar, Enter para seleccionar, Escape para cerrar',
    },
    onboarding: {
      welcome: 'Bienvenido a C-Address',
      connect_step: 'Conecta tu billetera para comenzar.',
      verify_step: 'Completa la verificación de identidad.',
      complete: 'Comenzar',
      skip: 'Omitir',
    },
    profile: {
      title: 'Perfil',
      accountOverview: 'Resumen de la Cuenta',
      walletAddress: 'Dirección de la Billetera',
      copyAddress: 'Copiar dirección',
      addressCopied: 'Dirección copiada al portapapeles',
      copyFailed: 'No se pudo copiar la dirección',
      network: 'Red',
      balance: 'Saldo',
      assets: 'Activos',
      noAssets: 'No se encontraron activos',
      transactionHistory: 'Historial de Transacciones',
      noTransactions: 'Aún no hay transacciones',
      settings: 'Configuración',
      language: 'Idioma',
      notifications: 'Notificaciones',
      security: 'Seguridad',
      editProfile: 'Editar Perfil',
      saveChanges: 'Guardar Cambios',
      profileSaved: 'Perfil guardado',
      profileSaveFailed: 'No se pudo guardar el perfil',
      loadFailed: 'No se pudo cargar el perfil',
      retry: 'Reintentar',
      connectedSince: 'Conectado desde',
      unknownNetwork: 'Red desconocida',
    },
    errors: {
      wallet_not_found: 'Instale una billetera Stellar para continuar.',
      connection_failed: 'No se pudo conectar a su billetera.',
      network_mismatch: 'Cambie a la red correcta.',
      transaction_failed: 'La transacción falló. Inténtelo de nuevo.',
      invalid_address: 'La dirección no es válida.',
    },
    footer: {
      summary: 'La capa de incorporación para dApps de Soroban. Fondea cualquier C-address directamente desde un CEX, una rampa de entrada fiat o una G-address existente.',
      protocol: 'Protocolo',
      resources: 'Recursos',
      bridge: 'Puente G → C',
      onramp: 'Rampa fiat',
      cex: 'Retiro desde CEX',
      docs: 'Documentación de Soroban',
      github: 'GitHub',
      stellar: 'Stellar',
      language: 'Idioma',
      disclaimer: 'Creado para el ecosistema Stellar Soroban. No es asesoramiento financiero.',
      protocolName: 'Protocolo C-Address Bridge',
    },
    cex: {
      title: 'Enrutamiento de retiros desde CEX',
      subtitle: 'Envía los retiros de tu exchange centralizado directamente a una dirección C de Soroban.',
      openHelp: 'Abrir centro de ayuda',
      step1Title: '1. Selecciona tu exchange',
      minWithdrawal: 'Mín.: {amount}',
      step2Title: '2. Introduce tu dirección C',
      step2Hint: 'La dirección de tu cuenta inteligente de Soroban. Las direcciones C empiezan por la letra C y son distintas de las direcciones G habituales de Stellar.',
      addressInputLabel: 'Dirección C de Soroban',
      addressValid: 'Dirección C válida',
      addressError: 'Dirección C no válida: debe ser una dirección de contrato de Soroban válida (empieza por C).',
      copiedAnnouncement: 'Dirección C copiada al portapapeles.',
      copyFailedAnnouncement: 'No se pudo copiar. Revisa los permisos del portapapeles e inténtalo de nuevo.',
      step3Title: '3. Detalles del retiro para {name}',
      bridgeComingSoon: 'Dirección de depósito del puente aún no configurada',
      bridgeComingSoonBody: 'Esta instalación todavía no ha configurado una dirección de depósito del puente. Mientras tanto, usa la pestaña Puente para convertir un pago a una dirección G en tu dirección C.',
      depositAddressLabel: 'Tu dirección C (como referencia)',
      copyAddress: 'Copiar dirección C',
      copyFailed: 'No se pudo copiar',
      openExchange: 'Abrir retiro en {name}',
      enterAddressPrompt: 'Introduce arriba una dirección C válida para ver los detalles del retiro.',
      whyTitle: '¿Por qué enviar a una dirección C?',
      why1: 'Los fondos llegan directamente a tu cuenta inteligente de Soroban.',
      why2: 'Sin una dirección G intermedia que gestionar o proteger.',
      why3: 'Funciona con cualquier exchange que admita retiros en Stellar.',
      needHelpTitle: '¿Necesitas ayuda?',
      needHelpBody: 'Lee la guía paso a paso para retirar desde un exchange a una dirección C.',
      openHelpCentre: 'Abrir centro de ayuda',
      exchangeDetailsTitle: 'Detalles del exchange',
      exchangeLabel: 'Exchange',
      minWithdrawalLabel: 'Retiro mínimo',
      feeLabel: 'Comisión',
    },
    referral: {
      shareButton: 'Compartir',
      shareTitle: 'Únete a mí en C-Address',
      shareText: 'Usa mi enlace de referido para empezar: {link}',
      shareFailedAnnouncement: 'No se pudo compartir. Enlace copiado en su lugar.',
      sharedAnnouncement: 'Enlace de referido compartido.',
    },
  },
  fr: {
    common: {
      connect_wallet: 'Connecter le Portefeuille',
      disconnect: 'Déconnecter',
      disconnectWalletLabel: 'Déconnecter le portefeuille',
      disconnectWallet: 'Déconnecter le portefeuille',
      loading: 'Chargement...',
      error: 'Erreur',
      success: 'Succès',
      cancel: 'Annuler',
      confirm: 'Confirmer',
      back: 'Retour',
      next: 'Suivant',
      submit: 'Soumettre',
      help: 'Aide',
      search_help: 'Rechercher de l\'aide...',
      no_results: 'Aucun résultat trouvé',
    },
    bridge: {
      title: 'Transférer des Actifs',
      source_network: 'Réseau Source',
      destination_network: 'Réseau de Destination',
      amount: 'Montant',
      transfer: 'Transférer',
      insufficient_balance: 'Solde insuffisant',
      subtitle: 'Déplacez des fonds d\'une G-address Stellar classique vers une C-address Soroban.',
      from_label: 'Depuis',
      to_label: 'Vers',
      amount_label: 'Montant',
      amount_placeholder: '0,00',
      max: 'Max',
      maxLabel: 'Utiliser le montant maximum',
      available: 'Disponible',
      estimated_fee: 'Frais estimés',
      you_receive: 'Vous recevez',
      review_transfer: 'Vérifier le transfert',
      confirm_transfer: 'Confirmer le transfert',
      connect_first: 'Connectez votre portefeuille pour transférer des actifs.',
      enter_amount: 'Saisissez un montant pour continuer.',
      invalid_amount: 'Veuillez saisir un montant valide.',
      amount_required: 'Le montant est requis.',
      bridge_success: 'Transfert envoyé avec succès.',
      bridge_failed: 'Le transfert a échoué. Veuillez réessayer.',
      wallet_required: 'Un portefeuille connecté est requis.',
      network_required: 'Veuillez sélectionner un réseau.',
      loading_balance: 'Chargement du solde...',
      refresh_balance: 'Actualiser le solde',
      refreshBalanceLabel: 'Actualiser le solde',
      back_to_home: 'Retour à l\'accueil',
    },
    help: {
      title: 'Centre d\'Aide',
      search_placeholder: 'Rechercher de l\'aide...',
      c_address_explanation: 'Une C-address est un compte intelligent Soroban. Elle commence par C et comporte 56 caractères. Contrairement à une G-address, il s\'agit d\'un contrat intelligent qui peut détenir des actifs et exécuter de la logique sur le réseau Soroban.',
      g_address_explanation: 'Une G-address est un compte Stellar classique. Elle commence par G et comporte 56 caractères. C\'est le type de compte standard sur Stellar et elle peut financer des C-addresses.',
      fee_explanation: 'Les frais sont payés en XLM pour couvrir le coût de la transaction sur le réseau Stellar. Les opérations de contrats intelligents Soroban nécessitent des frais réduits pour compenser les nœuds du réseau.',
      bridge_explanation: 'Le Pont G → C vous permet d\'envoyer des fonds depuis une G-address Stellar classique vers une C-address Soroban. C\'est utile si vous possédez déjà des XLM ou d\'autres actifs sur Stellar et souhaitez les utiliser dans des dApps Soroban.',
      onramp_explanation: 'L\'Onramp Fiat vous permet d\'acheter des cryptomonnaies par carte de crédit et de les envoyer directement à votre C-address. C\'est le moyen le plus simple de commencer si vous ne possédez pas encore d\'actifs Stellar.',
      cex_explanation: 'Le Retrait CEX vous permet de retirer des fonds directement d\'un exchange centralisé vers votre C-address. Cela évite de devoir d\'abord retirer vers une G-address puis effectuer un pont.',
      close: 'Fermer',
      keyboard_hint: 'Utilisez Tab pour naviguer, Entrée pour sélectionner, Échap pour fermer',
    },
    onboarding: {
      welcome: 'Bienvenue sur C-Address',
      connect_step: 'Connectez votre portefeuille pour commencer.',
      verify_step: 'Complétez la vérification d\'identité.',
      complete: 'Commencer',
      skip: 'Ignorer',
    },
    profile: {
      title: 'Profil',
      accountOverview: 'Aperçu du Compte',
      walletAddress: 'Adresse du Portefeuille',
      copyAddress: 'Copier l\'adresse',
      addressCopied: 'Adresse copiée dans le presse-papiers',
      copyFailed: 'Impossible de copier l\'adresse',
      network: 'Réseau',
      balance: 'Solde',
      assets: 'Actifs',
      noAssets: 'Aucun actif trouvé',
      transactionHistory: 'Historique des Transactions',
      noTransactions: 'Aucune transaction pour le moment',
      settings: 'Paramètres',
      language: 'Langue',
      notifications: 'Notifications',
      security: 'Sécurité',
      editProfile: 'Modifier le Profil',
      saveChanges: 'Enregistrer les Modifications',
      profileSaved: 'Profil enregistré',
      profileSaveFailed: 'Impossible d\'enregistrer le profil',
      loadFailed: 'Impossible de charger le profil',
      retry: 'Réessayer',
      connectedSince: 'Connecté depuis',
      unknownNetwork: 'Réseau inconnu',
    },
    errors: {
      wallet_not_found: 'Veuillez installer un portefeuille Stellar pour continuer.',
      connection_failed: 'Impossible de se connecter à votre portefeuille.',
      network_mismatch: 'Veuillez passer au réseau correct.',
      transaction_failed: 'La transaction a échoué. Veuillez réessayer.',
      invalid_address: 'L\'adresse n\'est pas valide.',
    },
    footer: {
      summary: "La couche d'intégration pour les dApps Soroban. Alimentez n'importe quelle C-address directement depuis un CEX, une passerelle fiat ou une G-address existante.",
      protocol: 'Protocole',
      resources: 'Ressources',
      bridge: 'Pont G → C',
      onramp: 'Passerelle fiat',
      cex: 'Retrait depuis un CEX',
      docs: 'Documentation Soroban',
      github: 'GitHub',
      stellar: 'Stellar',
      language: 'Langue',
      disclaimer: "Conçu pour l'écosystème Stellar Soroban. Ne constitue pas un conseil financier.",
      protocolName: 'Protocole C-Address Bridge',
    },
    cex: {
      title: 'Routage des retraits CEX',
      subtitle: 'Acheminez les retraits de votre plateforme d\'échange centralisée directement vers une adresse C Soroban.',
      openHelp: 'Ouvrir le centre d\'aide',
      step1Title: '1. Choisissez votre plateforme',
      minWithdrawal: 'Min. : {amount}',
      step2Title: '2. Saisissez votre adresse C',
      step2Hint: 'L\'adresse de votre compte intelligent Soroban. Les adresses C commencent par la lettre C et sont distinctes des adresses G Stellar classiques.',
      addressInputLabel: 'Adresse C Soroban',
      addressValid: 'Adresse C valide',
      addressError: 'Adresse C invalide : elle doit être une adresse de contrat Soroban valide (commençant par C).',
      copiedAnnouncement: 'Adresse C copiée dans le presse-papiers.',
      copyFailedAnnouncement: 'Échec de la copie. Vérifiez les autorisations du presse-papiers et réessayez.',
      step3Title: '3. Détails du retrait pour {name}',
      bridgeComingSoon: 'Adresse de dépôt du pont pas encore configurée',
      bridgeComingSoonBody: 'Ce déploiement n\'a pas encore configuré d\'adresse de dépôt pour le pont. En attendant, utilisez l\'onglet Pont pour convertir un paiement vers une adresse G en paiement vers votre adresse C.',
      depositAddressLabel: 'Votre adresse C (pour référence)',
      copyAddress: 'Copier l\'adresse C',
      copyFailed: 'Échec de la copie',
      openExchange: 'Ouvrir le retrait {name}',
      enterAddressPrompt: 'Saisissez une adresse C valide ci-dessus pour voir les détails du retrait.',
      whyTitle: 'Pourquoi passer par une adresse C ?',
      why1: 'Les fonds arrivent directement sur votre compte intelligent Soroban.',
      why2: 'Aucune adresse G intermédiaire à gérer ou à sécuriser.',
      why3: 'Fonctionne avec toute plateforme prenant en charge les retraits Stellar.',
      needHelpTitle: 'Besoin d\'aide ?',
      needHelpBody: 'Consultez le guide pas à pas pour retirer depuis une plateforme vers une adresse C.',
      openHelpCentre: 'Ouvrir le centre d\'aide',
      exchangeDetailsTitle: 'Détails de la plateforme',
      exchangeLabel: 'Plateforme',
      minWithdrawalLabel: 'Retrait minimum',
      feeLabel: 'Frais',
    },
    referral: {
      shareButton: 'Partager',
      shareTitle: 'Rejoignez-moi sur C-Address',
      shareText: 'Utilisez mon lien de parrainage pour commencer : {link}',
      shareFailedAnnouncement: "Échec du partage. Lien copié à la place.",
      sharedAnnouncement: 'Lien de parrainage partagé.',
    },
  },
  pt: {
    common: {
      connect_wallet: 'Conectar Carteira',
      disconnect: 'Desconectar',
      disconnectWalletLabel: 'Desconectar carteira',
      disconnectWallet: 'Desconectar carteira',
      loading: 'Carregando...',
      error: 'Erro',
      success: 'Sucesso',
      cancel: 'Cancelar',
      confirm: 'Confirmar',
      back: 'Voltar',
      next: 'Próximo',
      submit: 'Enviar',
      help: 'Ajuda',
      search_help: 'Pesquisar ajuda...',
      no_results: 'Nenhum resultado encontrado',
    },
    bridge: {
      title: 'Transferir Ativos',
      source_network: 'Rede de Origem',
      destination_network: 'Rede de Destino',
      amount: 'Quantia',
      transfer: 'Transferir',
      insufficient_balance: 'Saldo insuficiente',
      subtitle: 'Mova fundos de uma G-address clássica da Stellar para uma C-address Soroban.',
      from_label: 'De',
      to_label: 'Para',
      amount_label: 'Valor',
      amount_placeholder: '0,00',
      max: 'Máx',
      maxLabel: 'Usar valor máximo',
      available: 'Disponível',
      estimated_fee: 'Taxa estimada',
      you_receive: 'Você recebe',
      review_transfer: 'Revisar transferência',
      confirm_transfer: 'Confirmar transferência',
      connect_first: 'Conecte sua carteira para transferir ativos.',
      enter_amount: 'Insira um valor para continuar.',
      invalid_amount: 'Insira um valor válido.',
      amount_required: 'O valor é obrigatório.',
      bridge_success: 'Transferência enviada com sucesso.',
      bridge_failed: 'A transferência falhou. Tente novamente.',
      wallet_required: 'É necessária uma carteira conectada.',
      network_required: 'Selecione uma rede.',
      loading_balance: 'Carregando saldo...',
      refresh_balance: 'Atualizar saldo',
      refreshBalanceLabel: 'Atualizar saldo',
      back_to_home: 'Voltar ao início',
    },
    help: {
      title: 'Central de Ajuda',
      search_placeholder: 'Pesquisar ajuda...',
      c_address_explanation: 'Uma C-address é uma conta inteligente Soroban. Ela começa com C e tem 56 caracteres. Diferente de uma G-address, é um contrato inteligente que pode manter ativos e executar lógica na rede Soroban.',
      g_address_explanation: 'Uma G-address é uma conta clássica da Stellar. Ela começa com G e tem 56 caracteres. É o tipo de conta padrão na Stellar e pode financiar C-addresses.',
      fee_explanation: 'As taxas são pagas em XLM para cobrir o custo da transação na rede Stellar. As operações de contratos inteligentes Soroban exigem uma pequena taxa para compensar os nós da rede.',
      bridge_explanation: 'A Ponte G → C permite enviar fundos de uma G-address clássica da Stellar para uma C-address Soroban. Isso é útil se você já tem XLM ou outros ativos na Stellar e quer usá-los em dApps Soroban.',
      onramp_explanation: 'O Onramp Fiat permite comprar criptomoedas com cartão de crédito e enviá-las diretamente para sua C-address. Esta é a maneira mais fácil de começar se você ainda não tem ativos Stellar.',
      cex_explanation: 'O Saque CEX permite sacar fundos diretamente de uma exchange centralizada para sua C-address. Isso evita a necessidade de primeiro sacar para uma G-address e depois fazer a ponte.',
      close: 'Fechar',
      keyboard_hint: 'Use Tab para navegar, Enter para selecionar, Escape para fechar',
    },
    onboarding: {
      welcome: 'Bem-vindo ao C-Address',
      connect_step: 'Conecte sua carteira para começar.',
      verify_step: 'Complete a verificação de identidade.',
      complete: 'Começar',
      skip: 'Pular',
    },
    profile: {
      title: 'Perfil',
      accountOverview: 'Visão Geral da Conta',
      walletAddress: 'Endereço da Carteira',
      copyAddress: 'Copiar endereço',
      addressCopied: 'Endereço copiado para a área de transferência',
      copyFailed: 'Não foi possível copiar o endereço',
      network: 'Rede',
      balance: 'Saldo',
      assets: 'Ativos',
      noAssets: 'Nenhum ativo encontrado',
      transactionHistory: 'Histórico de Transações',
      noTransactions: 'Ainda não há transações',
      settings: 'Configurações',
      language: 'Idioma',
      notifications: 'Notificações',
      security: 'Segurança',
      editProfile: 'Editar Perfil',
      saveChanges: 'Salvar Alterações',
      profileSaved: 'Perfil salvo',
      profileSaveFailed: 'Não foi possível salvar o perfil',
      loadFailed: 'Não foi possível carregar o perfil',
      retry: 'Tentar novamente',
      connectedSince: 'Conectado desde',
      unknownNetwork: 'Rede desconhecida',
    },
    errors: {
      wallet_not_found: 'Instale uma carteira Stellar para continuar.',
      connection_failed: 'Não foi possível conectar à sua carteira.',
      network_mismatch: 'Mude para a rede correta.',
      transaction_failed: 'A transação falhou. Tente novamente.',
      invalid_address: 'O endereço não é válido.',
    },
    footer: {
      summary: 'A camada de integração para dApps Soroban. Financie qualquer C-address diretamente de uma CEX, de uma rampa fiat ou de uma G-address existente.',
      protocol: 'Protocolo',
      resources: 'Recursos',
      bridge: 'Ponte G → C',
      onramp: 'Rampa fiat',
      cex: 'Saque de CEX',
      docs: 'Documentação do Soroban',
      github: 'GitHub',
      stellar: 'Stellar',
      language: 'Idioma',
      disclaimer: 'Criado para o ecossistema Stellar Soroban. Não é aconselhamento financeiro.',
      protocolName: 'Protocolo C-Address Bridge',
    },
    cex: {
      title: 'Roteamento de saques de CEX',
      subtitle: 'Envie os saques da sua corretora centralizada diretamente para um endereço C da Soroban.',
      openHelp: 'Abrir central de ajuda',
      step1Title: '1. Selecione sua corretora',
      minWithdrawal: 'Mín.: {amount}',
      step2Title: '2. Informe seu endereço C',
      step2Hint: 'O endereço da sua conta inteligente Soroban. Endereços C começam com a letra C e são diferentes dos endereços G comuns da Stellar.',
      addressInputLabel: 'Endereço C da Soroban',
      addressValid: 'Endereço C válido',
      addressError: 'Endereço C inválido: deve ser um endereço de contrato Soroban válido (começa com C).',
      copiedAnnouncement: 'Endereço C copiado para a área de transferência.',
      copyFailedAnnouncement: 'Falha ao copiar. Verifique as permissões da área de transferência e tente novamente.',
      step3Title: '3. Detalhes do saque para {name}',
      bridgeComingSoon: 'Endereço de depósito da ponte ainda não configurado',
      bridgeComingSoonBody: 'Esta implantação ainda não configurou um endereço de depósito da ponte. Enquanto isso, use a aba Ponte para converter um pagamento para endereço G em um pagamento para o seu endereço C.',
      depositAddressLabel: 'Seu endereço C (para referência)',
      copyAddress: 'Copiar endereço C',
      copyFailed: 'Falha ao copiar',
      openExchange: 'Abrir saque na {name}',
      enterAddressPrompt: 'Informe acima um endereço C válido para ver os detalhes do saque.',
      whyTitle: 'Por que enviar para um endereço C?',
      why1: 'Os fundos chegam diretamente na sua conta inteligente Soroban.',
      why2: 'Nenhum endereço G intermediário para gerenciar ou proteger.',
      why3: 'Funciona com qualquer corretora que suporte saques na Stellar.',
      needHelpTitle: 'Precisa de ajuda?',
      needHelpBody: 'Leia o guia passo a passo para sacar de uma corretora para um endereço C.',
      openHelpCentre: 'Abrir central de ajuda',
      exchangeDetailsTitle: 'Detalhes da corretora',
      exchangeLabel: 'Corretora',
      minWithdrawalLabel: 'Saque mínimo',
      feeLabel: 'Taxa',
    },
    referral: {
      shareButton: 'Compartilhar',
      shareTitle: 'Junte-se a mim no C-Address',
      shareText: 'Use meu link de indicação para começar: {link}',
      shareFailedAnnouncement: 'Falha ao compartilhar. Link copiado em vez disso.',
      sharedAnnouncement: 'Link de indicação compartilhado.',
    },
  },
  ar: {
    common: {
      connect_wallet: 'ربط المحفظة',
      disconnect: 'قطع الاتصال',
      disconnectWalletLabel: 'قطع اتصال المحفظة',
      disconnectWallet: 'قطع اتصال المحفظة',
      loading: 'جارٍ التحميل...',
      error: 'خطأ',
      success: 'نجاح',
      cancel: 'إلغاء',
      confirm: 'تأكيد',
      back: 'رجوع',
      next: 'التالي',
      submit: 'إرسال',
      help: 'مساعدة',
      search_help: 'البحث في المساعدة...',
      no_results: 'لا توجد نتائج',
    },
    bridge: {
      title: 'جسر الأصول',
      source_network: 'الشبكة المصدر',
      destination_network: 'شبكة الوجهة',
      amount: 'المبلغ',
      transfer: 'تحويل',
      insufficient_balance: 'رصيد غير كافٍ',
      subtitle: 'نقل الأموال من عنوان Stellar الكلاسيكي G إلى عنوان Soroban C.',
      from_label: 'من',
      to_label: 'إلى',
      amount_label: 'المبلغ',
      amount_placeholder: '0.00',
      max: 'الحد الأقصى',
      maxLabel: 'استخدام الحد الأقصى للمبلغ',
      available: 'المتاح',
      estimated_fee: 'الرسوم التقديرية',
      you_receive: 'ستستلم',
      review_transfer: 'مراجعة التحويل',
      confirm_transfer: 'تأكيد التحويل',
      connect_first: 'قم بربط محفظتك لجسر الأصول.',
      enter_amount: 'أدخل مبلغاً للمتابعة.',
      invalid_amount: 'يرجى إدخال مبلغ صحيح.',
      amount_required: 'المبلغ مطلوب.',
      bridge_success: 'تم إرسال التحويل بنجاح.',
      bridge_failed: 'فشل التحويل. يرجى المحاولة مجدداً.',
      wallet_required: 'يلزم ربط محفظة.',
      network_required: 'يرجى تحديد شبكة.',
      loading_balance: 'جارٍ تحميل الرصيد...',
      refresh_balance: 'تحديث الرصيد',
      refreshBalanceLabel: 'تحديث الرصيد',
      back_to_home: 'العودة للرئيسية',
      review_title: 'راجع تحويلك',
      review_subtitle: 'تحقق من التفاصيل أدناه قبل التأكيد.',
      lock_options: 'خيارات القفل',
      lock_transfer: 'قفل هذا التحويل',
      unlock_at: 'فتح القفل في',
      mainnet_prompt_title: 'أنت على الشبكة الرئيسية',
      mainnet_prompt_body: 'هذا التحويل يحرك أموالاً حقيقية. تابع فقط إذا كنت متأكداً.',
      mainnet_continue: 'المتابعة على الشبكة الرئيسية',
      announcing_review: 'تم فتح خطوة المراجعة.',
      announcing_success: 'تم إرسال التحويل بنجاح.',
      announcing_error: 'فشل التحويل. يرجى المحاولة مجدداً.',
    },
    landing: {
      title: 'ابدأ مع C-Address',
      subtitle: 'جسر، شراء، أو سحب الأموال مباشرةً إلى حساب Soroban الذكي.',
      get_started: 'ابدأ الآن',
      bridge_cta: 'جسر الأصول',
      onramp_cta: 'شراء بالبطاقة',
      cex_cta: 'سحب من منصة تداول',
    },
    notFound: {
      title: 'الصفحة غير موجودة',
      body: 'الصفحة التي تبحث عنها غير موجودة أو تم نقلها.',
      back_home: 'العودة للرئيسية',
    },
    error: {
      title: 'حدث خطأ ما',
      body: 'حدث خطأ غير متوقع. يرجى المحاولة مجدداً.',
      retry: 'حاول مجدداً',
    },
    transaction: {
      title: 'تفاصيل المعاملة',
      status: 'الحالة',
      hash: 'رمز المعاملة',
      from: 'من',
      to: 'إلى',
      amount: 'المبلغ',
      network: 'الشبكة',
      timestamp: 'الوقت',
      not_found: 'المعاملة غير موجودة',
      loading: 'جارٍ تحميل المعاملة...',
      view_explorer: 'عرض في المستكشف',
      receipt_title: 'الإيصال',
      confirmation_title: 'تأكيد المعاملة',
      confirmation_body: 'راجع وأكد هذه المعاملة في محفظتك.',
    },
    help: {
      title: 'مركز المساعدة',
      search_label: 'البحث في مقالات المساعدة',
      search_placeholder: 'البحث عن مساعدة...',
      c_address_title: 'ما هو C-address؟',
      g_address_title: 'ما هو G-address؟',
      fee_title: 'كيف تعمل الرسوم؟',
      bridge_title: 'كيف يعمل جسر G → C؟',
      onramp_title: 'كيف يعمل الإدخال الورقي؟',
      cex_title: 'كيف تعمل سحوبات CEX؟',
      c_address_explanation: 'C-address هو حساب Soroban الذكي. يبدأ بحرف C وطوله 56 حرفاً.',
      g_address_explanation: 'G-address هو حساب Stellar الكلاسيكي. يبدأ بحرف G وطوله 56 حرفاً.',
      fee_explanation: 'تُدفع الرسوم بـ XLM لتغطية تكلفة المعاملة على شبكة Stellar.',
      bridge_explanation: 'يتيح جسر G → C إرسال الأموال من G-address إلى C-address.',
      onramp_explanation: 'يتيح لك الإدخال الورقي شراء العملات الرقمية ببطاقة ائتمان وإرسالها إلى C-address.',
      cex_explanation: 'يتيح سحب CEX تحويل الأموال مباشرةً من منصة تداول مركزية إلى C-address.',
      close: 'إغلاق',
      keyboard_hint: 'استخدم Tab للتنقل، Enter للتحديد، Escape للإغلاق',
    },
    onboarding: {
      welcome: 'مرحباً بك في C-Address',
      connect_step: 'اربط محفظتك للبدء.',
      verify_step: 'أكمل التحقق من الهوية.',
      complete: 'ابدأ',
      skip: 'تخطي',
    },
    profile: {
      title: 'الملف الشخصي',
      accountOverview: 'نظرة عامة على الحساب',
      walletAddress: 'عنوان المحفظة',
      copyAddress: 'نسخ العنوان',
      addressCopied: 'تم نسخ العنوان إلى الحافظة',
      copyFailed: 'تعذّر نسخ العنوان',
      network: 'الشبكة',
      balance: 'الرصيد',
      assets: 'الأصول',
      noAssets: 'لا توجد أصول',
      transactionHistory: 'سجل المعاملات',
      noTransactions: 'لا توجد معاملات بعد',
      settings: 'الإعدادات',
      language: 'اللغة',
      notifications: 'الإشعارات',
      security: 'الأمان',
      editProfile: 'تعديل الملف',
      saveChanges: 'حفظ التغييرات',
      profileSaved: 'تم حفظ الملف',
      profileSaveFailed: 'تعذّر حفظ الملف',
      loadFailed: 'تعذّر تحميل الملف',
      retry: 'إعادة المحاولة',
      connectedSince: 'متصل منذ',
      unknownNetwork: 'شبكة غير معروفة',
    },
    errors: {
      wallet_not_found: 'يرجى تثبيت محفظة Stellar للمتابعة.',
      connection_failed: 'تعذّر الاتصال بمحفظتك.',
      network_mismatch: 'يرجى التبديل إلى الشبكة الصحيحة.',
      transaction_failed: 'فشلت المعاملة. يرجى المحاولة مجدداً.',
      invalid_address: 'العنوان غير صحيح.',
    },
    cex: {
      title: 'توجيه سحب CEX',
      subtitle: 'وجّه سحوبات منصة التداول المركزية مباشرةً إلى C-address.',
      openHelp: 'فتح مركز المساعدة',
      step1Title: '1. اختر منصة التداول',
      minWithdrawal: 'الحد الأدنى: {amount}',
      step2Title: '2. أدخل C-Address',
      step2Hint: 'عنوان حسابك الذكي على Soroban. تبدأ C-addresses بحرف C.',
      addressInputLabel: 'C-address على Soroban',
      addressValid: 'C-address صحيح',
      addressError: 'C-address غير صحيح — يجب أن يكون عنوان عقد Soroban صحيحاً (يبدأ بـ C).',
      copiedAnnouncement: 'تم نسخ C-address إلى الحافظة.',
      copyFailedAnnouncement: 'فشل النسخ. تحقق من أذونات الحافظة وحاول مجدداً.',
      step3Title: '3. تفاصيل السحب لـ {name}',
      bridgeComingSoon: 'عنوان إيداع الجسر غير مهيأ بعد',
      bridgeComingSoonBody: 'لم يتم إعداد عنوان إيداع الجسر لهذا النشر. في غضون ذلك، استخدم تبويب الجسر.',
      depositAddressLabel: 'C-Address الخاص بك (للمرجع)',
      copyAddress: 'نسخ C-address',
      copyFailed: 'فشل النسخ',
      openExchange: 'فتح سحب {name}',
      enterAddressPrompt: 'يظهر C-address ورابط سحب المنصة هنا بعد إدخال عنوان صحيح.',
      whyTitle: 'لماذا التوجيه إلى C-address؟',
      why1: 'تصل الأموال مباشرةً إلى حسابك الذكي على Soroban.',
      why2: 'لا حاجة لإدارة G-address وسيط.',
      why3: 'يعمل مع أي منصة تدعم سحوبات Stellar.',
      needHelpTitle: 'تحتاج مساعدة؟',
      needHelpBody: 'اقرأ الدليل خطوة بخطوة للسحب من منصة تداول إلى C-address.',
      openHelpCentre: 'فتح مركز المساعدة',
      exchangeDetailsTitle: 'تفاصيل المنصة',
      exchangeLabel: 'المنصة',
      minWithdrawalLabel: 'الحد الأدنى للسحب',
      feeLabel: 'الرسوم',
    },
  },
};

export function getTranslations(locale: Locale): TranslationSet {
  return translations[locale] ?? translations[DEFAULT_LOCALE];
}

/** Values substituted into `{name}`-style placeholders in a translation. */
export type TranslationVars = Record<string, string | number>;

function interpolate(text: string, vars?: TranslationVars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

function lookup(locale: Locale, key: string): string {
  const set = getTranslations(locale);
  const parts = key.split('.');
  let current: unknown = set;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }
  return typeof current === 'string' ? current : key;
}

/**
- Translate a dot-path key, falling back to the key itself.
 *
- `t(locale, key, vars?)` translates in an explicit locale. `t(key, vars?)`
- uses the active locale (see {@link setLocale}).
 */
export function t(key: string, vars?: TranslationVars): string;
export function t(locale: Locale, key: string, vars?: TranslationVars): string;
export function t(a: string, b?: string | TranslationVars, c?: TranslationVars): string {
  if (typeof b === 'string') return interpolate(lookup(a as Locale, b), c);
  return interpolate(lookup(activeLocale, a), b);
}

/**
- Detect locale from browser (`navigator.languages` / `navigator.language`) or fallback to default.
- SSR-safe when `navigator` is unavailable.
 */
export function detectLocale(): Locale {
  if (typeof navigator === 'undefined') return DEFAULT_LOCALE;
  const candidates: readonly string[] =
    Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : navigator.language
        ? [navigator.language]
        : [];
  for (const raw of candidates) {
    const code = raw?.slice(0, 2).toLowerCase();
    if (code && SUPPORTED_LOCALES.includes(code as Locale)) {
      return code as Locale;
    }
  }
  return DEFAULT_LOCALE;
}

/**
- Normalize a locale-formatted decimal amount (e.g. `12,5` typed in es/fr/pt)
- into the plain dot-decimal string `toStroops`/`Number()` expect (#1194).
 *
- Accepts either `,` or `.` as the decimal separator — regardless of the
- active UI locale, since the device/keyboard locale a user types with is not
- guaranteed to match it. Returns `null` when the separators are ambiguous
- (both `,` and `.` present, e.g. a thousands-grouped `1,234.56`, or the same
- separator repeated, e.g. `1,234,567`) rather than guessing — callers should
- treat `null` the same as any other invalid amount.
 *
- Never touches stroop math: this only reshapes the string before it reaches
- `toStroops`, which keeps parsing plain dot-decimal strings exactly as
- before.
 */
export function parseLocaleAmount(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === "") return "";

  const hasComma = trimmed.includes(",");
  const hasDot = trimmed.includes(".");

  if (hasComma && hasDot) return null; // ambiguous: could be thousands + decimal

  const separator = hasComma ? "," : hasDot ? "." : null;
  if (!separator) return trimmed;

  const parts = trimmed.split(separator);
  if (parts.length > 2) return null; // e.g. "1,234,567" — ambiguous thousands grouping

  return parts.join(".");
}

/**
- Format a number for the given locale.
 */
export function formatNumber(value: number, locale: Locale = DEFAULT_LOCALE): string {
  return new Intl.NumberFormat(locale).format(value);
}

/**
- Format a currency amount for the given locale.
 */
export function formatCurrency(
  value: number,
  currency: string = 'USD',
  locale: Locale = DEFAULT_LOCALE,
): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value);
}

// ---------------------------------------------------------------------------
// Active locale
//
// `LocaleProvider` owns the user's choice (storage, browser detection) and
// mirrors it here, so components that only need strings can call
// `useTranslation()` without depending on the context, and stay in step with
// the language switcher.
// ---------------------------------------------------------------------------

let activeLocale: Locale = DEFAULT_LOCALE;
const listeners = new Set<() => void>();

/** The locale `t(key)` and `useTranslation()` currently translate into. */
export function getLocale(): Locale {
  return activeLocale;
}

/** Set the active locale. No-ops for unsupported values. */
export function setLocale(locale: Locale): void {
  if (!SUPPORTED_LOCALES.includes(locale) || locale === activeLocale) return;
  activeLocale = locale;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Translate in the active locale, re-rendering when it changes. */
export function useTranslation(): {
  locale: Locale;
  t: (key: string, vars?: TranslationVars) => string;
} {
  const locale = useSyncExternalStore(subscribe, getLocale, () => DEFAULT_LOCALE);
  const translate = useCallback(
    (key: string, vars?: TranslationVars) => interpolate(lookup(locale, key), vars),
    [locale],
  );
  return { locale, t: translate };
}

// ---------------------------------------------------------------------------
// Pluralization — #1198
//
// `tp(key, count, vars?)` selects the right plural form for the count using
// `Intl.PluralRules` (zero/one/two/few/many/other).  Keys are looked up with
// a `_${form}` suffix first, falling back to `_other`, then to the bare key
// so existing string keys remain unchanged (backwards compatible).
//
// Example translations:
//   "transactions_one": "1 transaction",
//   "transactions_other": "{count} transactions",
//
// Usage:
//   tp(locale, 'transactions', 3)           // → "3 transactions" (en)
//   tp('transactions', 1)                   // uses active locale → "1 transaction"
// ---------------------------------------------------------------------------

const pluralRulesCache: Partial<Record<Locale, Intl.PluralRules>> = {};

function getPluralRules(locale: Locale): Intl.PluralRules {
  if (!pluralRulesCache[locale]) {
    pluralRulesCache[locale] = new Intl.PluralRules(locale);
  }
  return pluralRulesCache[locale]!;
}

/** Translate with pluralization. `count` selects the plural form via `Intl.PluralRules`. */
export function tp(key: string, count: number, vars?: TranslationVars): string;
export function tp(locale: Locale, key: string, count: number, vars?: TranslationVars): string;
export function tp(
  a: string,
  b: string | number,
  c?: number | TranslationVars,
  d?: TranslationVars,
): string {
  let locale: Locale;
  let key: string;
  let count: number;
  let vars: TranslationVars | undefined;

  if (typeof b === 'string') {
    locale = a as Locale;
    key = b;
    count = c as number;
    vars = d;
  } else {
    locale = activeLocale;
    key = a;
    count = b;
    vars = c as TranslationVars | undefined;
  }

  const rules = getPluralRules(locale);
  const form = rules.select(count);
  const mergedVars = { ...vars, count };

  // Try `key_${form}` first, then `key_other`, then bare `key`.
  const candidates = [`${key}_${form}`, `${key}_other`, key];
  for (const candidate of candidates) {
    const raw = lookup(locale, candidate);
    if (raw !== candidate) return interpolate(raw, mergedVars);
  }
  return interpolate(lookup(locale, key), mergedVars);
}
