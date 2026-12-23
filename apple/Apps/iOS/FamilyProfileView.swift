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
        Group {
            if isLoading {
                ProgressView("Loading profile")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        contactCard
                        saveCard
                    }
                    .padding(16)
                }
            }
        }
        .stagedScreenBackground()
        .navigationTitle("Family Profile")
        .task { await load() }
    }

    private var contactCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Household Contact")
                    .font(.headline)
                Spacer()
                StatusPill(text: "Family", color: .stagedAmber)
            }
            if !fullName.isEmpty {
                labeledValue("Account", value: fullName)
            }
            profileField("Phone", text: $phone, isPhone: true)
            profileField("Address", text: $address)
            profileField("Family Email", text: $familyEmail, isEmail: true)
        }
        .stagedCardStyle()
    }

    private var saveCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Button {
                Task { await save() }
            } label: {
                Text(isSaving ? "Saving…" : "Save Changes")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .tint(Color.stagedEmerald)
            .disabled(isSaving)

            if let statusMessage, !statusMessage.isEmpty {
                StatusPill(text: statusMessage, color: .stagedEmerald)
            }
            if let errorMessage, !errorMessage.isEmpty {
                Text(errorMessage)
                    .font(.caption)
                    .foregroundStyle(Color.stagedLiveRed)
            }
        }
        .stagedCardStyle()
    }

    private func labeledValue(_ title: String, value: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.caption.weight(.semibold))
                .foregroundStyle(.secondary)
            Text(value)
                .font(.body)
        }
    }

    private func profileField(
        _ title: String,
        text: Binding<String>,
        isPhone: Bool = false,
        isEmail: Bool = false
    ) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.caption.weight(.semibold))
                .foregroundStyle(.secondary)
            TextField(title, text: text)
                .keyboardType(isPhone ? .phonePad : (isEmail ? .emailAddress : .default))
                .textInputAutocapitalization(isEmail ? .never : .sentences)
                .autocorrectionDisabled(isEmail)
                .padding(12)
                .background(Color.stagedSurface)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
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
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    nameCard
                    sensitiveCard
                    if let statusMessage, !statusMessage.isEmpty {
                        StatusPill(text: statusMessage, color: .stagedAmber)
                            .stagedCardStyle()
                    }
                    if let errorMessage, !errorMessage.isEmpty {
                        Text(errorMessage)
                            .foregroundStyle(Color.stagedLiveRed)
                            .stagedCardStyle()
                    }
                }
                .padding(16)
            }
            .stagedScreenBackground()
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

    private var nameCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Name")
                .font(.headline)
            memberField("First name", text: $firstName)
            memberField("Last name", text: $lastName)
        }
        .stagedCardStyle()
    }

    private var sensitiveCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Sensitive Update Request")
                    .font(.headline)
                Spacer()
                StatusPill(text: "Pending", color: .stagedAmber)
            }
            TextField("Allergy / medical change request", text: $allergyUpdateRequest, axis: .vertical)
                .lineLimit(2...4)
                .padding(12)
                .background(Color.stagedSurface)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            Text("Allergy and medical updates are submitted for staff review rather than changed immediately.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .stagedCardStyle()
    }

    private func memberField(_ title: String, text: Binding<String>) -> some View {
        TextField(title, text: text)
            .padding(12)
            .background(Color.stagedSurface)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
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
