import OpenBackstageCore
import SwiftUI

/// Household profile editor for self-only contact fields (TASK-083).
struct FamilyProfileView: View {
    @ObservedObject var model: AppModel

    @State private var phone = ""
    @State private var address = ""
    @State private var familyEmail = ""
    @State private var fullName = ""
    @State private var isLoading = false
    @State private var isSaving = false
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    var body: some View {
        Form {
            if isLoading {
                Section {
                    ProgressView("Loading profile")
                }
            } else {
                Section("Household Contact") {
                    if !fullName.isEmpty {
                        LabeledContent("Account", value: fullName)
                    }
                    TextField("Phone", text: $phone)
                        .keyboardType(.phonePad)
                    TextField("Address", text: $address)
                    TextField("Family Email", text: $familyEmail)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                }

                Section {
                    Button(isSaving ? "Saving…" : "Save Changes") {
                        Task { await save() }
                    }
                    .disabled(isSaving)

                    if let statusMessage, !statusMessage.isEmpty {
                        Text(statusMessage)
                            .font(.caption)
                            .foregroundStyle(.green)
                    }
                    if let errorMessage, !errorMessage.isEmpty {
                        Text(errorMessage)
                            .font(.caption)
                            .foregroundStyle(.red)
                    }
                }
            }
        }
        .navigationTitle("Family Profile")
        .task { await load() }
    }

    @MainActor
    private func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let client = model.client
            let loaded = try await model.authorized {
                try await client.familyProfile()
            }
            fullName = loaded.profile.fullName
            phone = loaded.profile.phone ?? ""
            address = loaded.profile.address ?? ""
            familyEmail = loaded.profile.familyEmail ?? ""
            errorMessage = nil
        } catch {
            errorMessage = model.message(for: error)
        }
    }

    @MainActor
    private func save() async {
        isSaving = true
        statusMessage = nil
        errorMessage = nil
        defer { isSaving = false }
        do {
            let client = model.client
            _ = try await model.authorized {
                try await client.updateFamilyProfile(
                    phone: phone.trimmingCharacters(in: .whitespacesAndNewlines),
                    address: address.trimmingCharacters(in: .whitespacesAndNewlines),
                    familyEmail: familyEmail.trimmingCharacters(in: .whitespacesAndNewlines)
                )
            }
            statusMessage = "Profile saved."
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}

/// Sheet for routine member edits and sensitive update requests (TASK-083).
struct EditMemberSheet: View {
    @ObservedObject var model: AppModel
    let personId: Int
    @State var firstName: String
    @State var lastName: String
    var onSaved: () -> Void = {}

    @Environment(\.dismiss) private var dismiss
    @State private var allergyUpdateRequest = ""
    @State private var isSaving = false
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Name") {
                    TextField("First name", text: $firstName)
                    TextField("Last name", text: $lastName)
                }
                Section("Sensitive Update Request") {
                    TextField("Allergy / medical change request", text: $allergyUpdateRequest, axis: .vertical)
                        .lineLimit(2...4)
                    Text("Allergy and medical updates are submitted for staff review rather than changed immediately.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                if let statusMessage, !statusMessage.isEmpty {
                    Section {
                        Text(statusMessage)
                            .foregroundStyle(.orange)
                    }
                }
                if let errorMessage, !errorMessage.isEmpty {
                    Section {
                        Text(errorMessage)
                            .foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle("Edit Member")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        Task { await save() }
                    }
                    .disabled(isSaving)
                }
            }
        }
    }

    @MainActor
    private func save() async {
        isSaving = true
        statusMessage = nil
        errorMessage = nil
        defer { isSaving = false }
        do {
            let client = model.client
            let requestText = allergyUpdateRequest.trimmingCharacters(in: .whitespacesAndNewlines)
            let response = try await model.authorized {
                try await client.updateFamilyMember(
                    personId: personId,
                    firstName: firstName.trimmingCharacters(in: .whitespacesAndNewlines),
                    lastName: lastName.trimmingCharacters(in: .whitespacesAndNewlines),
                    allergyUpdateRequest: requestText.isEmpty ? nil : requestText
                )
            }
            if response.sensitiveChangeStatus == "pending_review" {
                statusMessage = "Submitted for review (not yet committed)."
            } else {
                onSaved()
                dismiss()
            }
        } catch {
            errorMessage = model.message(for: error)
        }
    }
}
