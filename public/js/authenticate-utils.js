const confirmDiv = document.getElementById("confirm-div");
const submitButton = document.getElementById("submit-button");
const usernameInput = document.querySelector('input[name="username"]');
const passwordInput = document.querySelector('input[name="password"]');

if (confirmDiv) {
    const confirmInput = document.querySelector('input[name="confirm"]');

    const compareInputs = () => {
        submitButton.disabled = usernameInput.value.length === 0
            || passwordInput.value.length === 0
            || passwordInput.value != confirmInput.value;
    };

    [usernameInput, passwordInput, confirmInput].forEach(el =>
        el.addEventListener("input", compareInputs)
    );

} else {
    passwordInput.addEventListener("input", (e) => {
        submitButton.disabled = usernameInput.value.length == 0 || passwordInput.value.length === 0;
    });
}
