package id.lestari.prospectra

import io.ktor.client.engine.darwin.Darwin

/** The iPhone, iPad and Apple Watch applications start here. */
fun appleClient(vault: Store, cache: Store, origin: String) = Client(Darwin.create(), vault, cache, origin)
