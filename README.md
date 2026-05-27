# Sistema de Trazabilidad Web

**Autor:** Emmanuel Alejandro Arévalo Aceves  
**Proyecto:** Sistema de trazabilidad web  

---

## Descripción general

El **Sistema de Trazabilidad Web** es una plataforma diseñada para administrar, consultar y dar seguimiento a procesos relacionados con productos, inventario, pedidos, movimientos y operaciones internas de una empresa o negocio.

El proyecto busca resolver la necesidad de contar con una herramienta centralizada que permita visualizar información importante de manera ordenada, reducir errores manuales, mejorar el control de datos y facilitar la toma de decisiones mediante una interfaz web accesible.

Este sistema está dirigido a negocios, administradores, personal operativo y usuarios internos que requieren llevar un control más preciso sobre sus productos, movimientos y procesos. Fue desarrollado en un contexto académico y práctico, aplicando conocimientos de desarrollo web, bases de datos, programación backend y diseño de interfaces.

---

## Objetivos

### Objetivo general

Desarrollar un sistema web que permita gestionar y dar seguimiento a la trazabilidad de productos, inventario y operaciones internas, facilitando el control de información y la administración de procesos dentro de una organización.

### Objetivos específicos

- Crear una plataforma web funcional y accesible desde un navegador.
- Implementar un sistema de gestión de productos e inventario.
- Registrar y consultar movimientos relacionados con los productos.
- Facilitar el seguimiento de pedidos y operaciones.
- Utilizar una base de datos para almacenar la información de forma estructurada.
- Diseñar una interfaz clara, ordenada y fácil de usar para el usuario.
- Aplicar buenas prácticas de programación y organización de archivos.

---

## Tecnologías utilizadas

El proyecto fue desarrollado utilizando las siguientes tecnologías:

### Frontend

- **HTML5:** estructura de las páginas web.
- **CSS3:** diseño visual, estilos y distribución de la interfaz.
- **JavaScript:** interacción dinámica con el usuario y consumo de datos del backend.

### Backend

- **Node.js:** entorno de ejecución para JavaScript del lado del servidor.
- **Express.js:** framework utilizado para crear rutas, servicios y APIs del sistema.

### Base de datos

- **MySQL:** sistema gestor de base de datos relacional utilizado para almacenar productos, pedidos, inventario, usuarios y movimientos.

### Herramientas de desarrollo

- **Visual Studio Code:** editor de código utilizado para el desarrollo.
- **Git:** sistema de control de versiones.
- **GitHub:** plataforma para alojar el repositorio del proyecto.
- **HeidiSQL / MySQL Workbench:** herramientas para administrar y consultar la base de datos.
- **Railway:** plataforma utilizada para despliegue y administración de servicios en la nube.

---

## Funcionalidades principales

El sistema cuenta con diferentes módulos y funcionalidades orientadas al control y seguimiento de información:

- Gestión de productos.
- Control de inventario.
- Consulta de existencias.
- Registro de pedidos.
- Seguimiento de movimientos.
- Administración de usuarios.
- Visualización de información mediante una interfaz web.
- Conexión con base de datos MySQL.
- Operaciones CRUD para crear, leer, actualizar y eliminar información.
- Organización de datos para mejorar la trazabilidad del negocio.

---

## Estructura del proyecto

La estructura general del proyecto se organiza de la siguiente manera:

```text
Sistema-de-trazabilidad-web/
│
├── backend/
│   ├── src/
│   │   ├── routes/
│   │   ├── controllers/
│   │   ├── services/
│   │   ├── config/
│   │   └── server.js
│   │
│   ├── package.json
│   └── package-lock.json
│
├── frontend/
│   ├── index.html
│   ├── css/
│   ├── js/
│   └── assets/
│
├── database/
│   └── estructura.sql
│
└── README.md